// Finds the packages that the game ships and checks their licences, for report.mjs and credits.mjs.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { init } from 'license-checker-rseidelsohn';

// The checker reads projects and licences with these two packages. Use its own copies.
const checkerRequire = createRequire(import.meta.resolve('license-checker-rseidelsohn'));
const Arborist = checkerRequire('@npmcli/arborist');
const parseLicence = checkerRequire('spdx-expression-parse');

/** The allow list of issue #30, as SPDX ids. "BSD" covers the forms without an advertising clause. */
export const allowed = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0',
]);

function accepts({ conjunction, left, right, license, plus, exception }) {
  if (conjunction === 'or') return accepts(left) || accepts(right);
  if (conjunction === 'and') return accepts(left) && accepts(right);
  return allowed.has(license) && !plus && !exception;
}

/** Anything unclear fails, such as a licence that the checker guessed from a file, which ends in "*". */
function isAllowed(licence) {
  try {
    return accepts(parseLicence(licence));
  } catch {
    return false;
  }
}

/** The checker leaves out what it cannot find or name, without a warning. Follow every dependency to find those gaps. */
async function findGaps(root, found) {
  const game = await new Arborist({ path: root }).loadActual();
  const gaps = [];
  const shipped = new Set([game]);
  for (const node of shipped) { // The loop also visits the packages that it adds.
    const id = `${node.packageName}@${node.version}`;
    if (node !== game && !found[id]) gaps.push(`${node.name}: the checker did not report it, so its licence is unknown`);
    for (const edge of node.edgesOut.values()) {
      if (edge.dev) continue;
      if (edge.to) shipped.add(edge.to.target);
      else if (edge.missing) gaps.push(`${edge.name}: not installed, so its licence is unknown (needed by ${id})`);
    }
  }
  return gaps;
}

export async function readPackages(root) {
  const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const found = await promisify(init)({ start: root, production: true });
  const gaps = await findGaps(root, found);
  delete found[`${project.name}@${project.version}`]; // The game itself.
  const packages = Object.entries(found).map(([id, info]) => {
    const licences = [info.licenses ?? 'UNKNOWN'].flat();
    return {
      name: id.slice(0, id.lastIndexOf('@')),
      version: id.slice(id.lastIndexOf('@') + 1),
      licence: licences.join(' AND '),
      allowed: licences.every(isAllowed),
      repository: info.repository ?? '',
      path: info.path,
    };
  });
  const failures = [
    ...packages.filter(entry => !entry.allowed).map(entry => `${entry.name}@${entry.version}: ${entry.licence} is not on the allow list`),
    ...gaps,
  ];
  return { project, packages, failures };
}
