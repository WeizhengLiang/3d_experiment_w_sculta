// Licence report for the packages that the game ships. Run `npm ci` first.
//   node tools/licences/report.mjs [project folder]
// Prints every production dependency, direct or not, and exits 1 if any licence is not allowed.
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { init } from 'license-checker-rseidelsohn';

/** The allow list of issue #30, as SPDX ids. "BSD" covers the forms without an advertising clause. */
export const allowed = new Set([
  'MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0',
]);

/** Anything unclear fails, such as a licence that the checker guessed from a file, which ends in "*". */
function isAllowed(licence) {
  const either = licence.includes(' OR '), both = licence.includes(' AND ');
  if (either && both) return false; // Read a nested expression by hand.
  const parts = licence.replace(/^\((.*)\)$/, '$1').split(/ OR | AND /);
  return either ? parts.some(part => allowed.has(part)) : parts.every(part => allowed.has(part));
}

export async function readPackages(root) {
  const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const found = await promisify(init)({ start: root, production: true });
  delete found[`${project.name}@${project.version}`]; // The game itself.
  const packages = Object.entries(found).map(([id, info]) => ({
    name: id.slice(0, id.lastIndexOf('@')),
    version: id.slice(id.lastIndexOf('@') + 1),
    licence: [info.licenses ?? 'UNKNOWN'].flat().join(' AND '),
    repository: info.repository ?? '',
  }));
  const names = new Set(packages.map(entry => entry.name));
  const failures = [
    ...packages.filter(entry => !isAllowed(entry.licence))
      .map(entry => `${entry.name}@${entry.version}: ${entry.licence} is not on the allow list`),
    ...Object.keys(project.dependencies ?? {}).filter(name => !names.has(name))
      .map(name => `${name}: not installed, so its licence is unknown`),
  ];
  return { project, packages, failures };
}

if (import.meta.main) {
  const { project, packages, failures } = await readPackages(process.argv[2] ?? fileURLToPath(new URL('../../', import.meta.url)));
  const counts = Object.entries(Object.groupBy(packages, entry => entry.licence)).map(([licence, list]) => `${licence}: ${list.length}`);
  console.log([
    `# Production dependency licences: ${project.name} ${project.version}`, '',
    '| Package | Version | Licence | Repository |', '| --- | --- | --- | --- |',
    ...packages.map(entry => `| ${entry.name} | ${entry.version} | ${entry.licence} | ${entry.repository} |`), '',
    `Packages: ${packages.length} (${counts.join(', ')}).`,
    `Allowed: ${[...allowed].join(', ')}.`, '',
    failures.length ? 'FAIL' : 'PASS: every licence is on the allow list.',
    ...failures.map(failure => '- ' + failure),
  ].join('\n'));
  if (failures.length) process.exitCode = 1;
}
