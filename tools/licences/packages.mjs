// Finds the packages that the game ships and checks their licences, for report.mjs and credits.mjs.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { init } from 'license-checker-rseidelsohn';

// The checker reads projects and licences with these packages. Use its own copies.
const checkerRequire = createRequire(import.meta.resolve('license-checker-rseidelsohn'));
const Arborist = checkerRequire('@npmcli/arborist');
const PackageJson = checkerRequire('@npmcli/package-json');
const parseLicence = checkerRequire('spdx-expression-parse');

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const { mitTerms } = JSON.parse(await read('notices.json'));
/** Only the words count. Files differ in their line breaks, bullets, quotes and capitals. */
const wordsOf = text => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Finds a text that has all of these terms, in order. A "…" in the terms stands for words that differ, such as an author's name. */
const matcher = terms => new RegExp(terms.split('…').map(wordsOf).join(' (?:.* )?'));

/**
 * The allow list of issue #30, as SPDX ids. "BSD" covers the forms without an advertising clause.
 * Each has its complete terms, from the SPDX licence list. They leave out the title, the copyright lines
 * and Apache's appendix, which are not terms.
 */
export const allowed = new Map([['MIT', matcher(mitTerms.join('\n'))]]);
for (const id of ['Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0']) {
  allowed.set(id, matcher(await read(`terms/${id}.txt`)));
}

function accepts({ conjunction, left, right, license, plus, exception }, test) {
  if (conjunction === 'or') return accepts(left, test) || accepts(right, test);
  if (conjunction === 'and') return accepts(left, test) && accepts(right, test);
  return allowed.has(license) && !plus && !exception && test(license);
}

/** Anything unclear fails, such as a licence that is not an SPDX expression. */
function isAllowed(licence, test = () => true) {
  try {
    return accepts(parseLicence(licence), test);
  } catch {
    return false;
  }
}

/** Whether a text has the complete terms of these licences, and not only a name, a heading or a part. Every licence must be allowed. */
export function hasTerms(licences, text) {
  const words = wordsOf(text);
  return licences.every(licence => isAllowed(licence, id => allowed.get(id).test(words)));
}

/** The licences that a package gives in its own package.json, in `license` and in an old-style `licenses` list. */
async function declaredLicences(path) {
  const { license, licenses } = (await PackageJson.load(path)).content;
  const names = [license ?? [], licenses ?? []].flat().map(entry => entry?.type ?? entry?.name ?? entry);
  return names.length ? [...new Set(names.map(name => typeof name === 'string' && name ? name : 'UNKNOWN'))] : ['UNKNOWN'];
}

/** Arborist marks a dependency as a development tool even when package.json lists it for production too. */
function ships({ dev, name, from }) {
  const { dependencies, optionalDependencies, peerDependencies } = from.package;
  return !dev || [dependencies, optionalDependencies, peerDependencies].some(list => list && Object.hasOwn(list, name));
}

/**
 * Follows every dependency to each installed copy, and reads its own package.json. npm's lock data can misstate a licence,
 * and the checker reports only one copy of a name and version. A package that the checker leaves out is a gap.
 */
async function readInstalled(root, found) {
  const { target: game } = await new Arborist({ path: root }).loadActual({ forceActual: true }); // Without npm's lock data.
  const gaps = [];
  const installed = new Map();
  const shipped = new Set([game]);
  for (const node of shipped) { // The loop also visits the packages that it adds.
    const id = `${node.packageName}@${node.version}`;
    if (node !== game) {
      installed.set(id, [...installed.get(id) ?? [], { path: node.path, licences: await declaredLicences(node.path) }]);
      if (!found[id]) gaps.push(`${node.name}: the checker did not report it, so check ${id} by hand`);
    }
    for (const edge of node.edgesOut.values()) {
      if (!ships(edge)) continue;
      if (edge.to) shipped.add(edge.to.target);
      else if (edge.missing) gaps.push(`${edge.name}: not installed, so its licence is unknown (needed by ${id})`);
    }
  }
  for (const id of Object.keys(found)) {
    if (!installed.has(id)) gaps.push(`${id}: the checker reported it, but no dependency leads to it`);
  }
  for (const [id, copies] of installed) {
    const declared = new Set(copies.map(({ licences }) => licences.join(' AND ')));
    if (declared.size > 1) gaps.push(`${id}: its installed copies declare different licences (${[...declared].join(', ')})`);
  }
  return { gaps, installed };
}

export async function readPackages(root) {
  const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const found = await promisify(init)({ start: root, production: true });
  // The game itself. The checker leaves out a dependency with the same name and version, which is then a gap.
  delete found[`${project.name}@${project.version}`];
  const { gaps, installed } = await readInstalled(root, found);
  const packages = [...installed].sort(([a], [b]) => a < b ? -1 : 1).map(([id, copies]) => {
    const licences = [...new Set(copies.flatMap(copy => copy.licences))];
    return {
      name: id.slice(0, id.lastIndexOf('@')),
      version: id.slice(id.lastIndexOf('@') + 1),
      licence: licences.join(' AND '),
      licences,
      allowed: licences.every(licence => isAllowed(licence)),
      repository: found[id]?.repository ?? '',
      paths: copies.map(copy => copy.path),
    };
  });
  const failures = [
    ...packages.filter(entry => !entry.allowed).map(entry => `${entry.name}@${entry.version}: ${entry.licence} is not on the allow list`),
    ...gaps,
  ];
  return { project, packages, failures };
}
