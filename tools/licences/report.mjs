// Licence report for the packages that the game ships. Run `npm ci` first.
//   node tools/licences/report.mjs [project folder]
// Prints every production dependency, direct or not, and exits 1 if any licence is not allowed.
import { fileURLToPath } from 'node:url';
import { allowed, readPackages } from './packages.mjs';

const { project, packages, failures } = await readPackages(process.argv[2] ?? fileURLToPath(new URL('../../', import.meta.url)));
const counts = Object.entries(Object.groupBy(packages, entry => entry.licence)).map(([licence, list]) => `${licence}: ${list.length}`);
console.log([
  `# Production dependency licences: ${project.name} ${project.version}`, '',
  '| Package | Version | Licence | Repository |', '| --- | --- | --- | --- |',
  ...packages.map(entry => `| ${entry.name} | ${entry.version} | ${entry.licence} | ${entry.repository} |`), '',
  `Packages: ${packages.length} (${counts.join(', ')}).`,
  `Allowed: ${[...allowed.keys()].join(', ')}.`, '',
  failures.length ? 'FAIL' : 'PASS: every licence is on the allow list.',
  ...failures.map(failure => '- ' + failure),
].join('\n'));
if (failures.length) process.exitCode = 1;
