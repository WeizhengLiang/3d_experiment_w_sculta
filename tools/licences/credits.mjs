// Writes content/credits.json from the licence report, assets/LICENSES.json and names.json.
//   node tools/licences/credits.mjs [--check]
// With --check it writes nothing, and exits 1 if the file is out of date.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { allowed, readPackages } from './report.mjs';

const ownWork = 'LicenseRef-Own-Work';
const root = new URL('../../', import.meta.url);
const target = new URL('content/credits.json', root);
const json = async path => JSON.parse(await readFile(new URL(path, root), 'utf8'));

const names = await json('tools/licences/names.json');
const { assets } = await json('assets/LICENSES.json');
const { packages, failures } = await readPackages(fileURLToPath(root));
if (failures.length) throw new Error('The licence report fails:\n' + failures.join('\n'));

function named(table, key) {
  if (!Object.hasOwn(names[table], key)) throw new Error(`Add ${key} to "${table}" in tools/licences/names.json.`);
  return names[table][key];
}

function withLicence(credit, licence) {
  const name = named('licences', licence);
  return { en: `${credit.en} (${name.en})`, 'zh-Hans': `${credit['zh-Hans']}（${name['zh-Hans']}）` };
}

function libraryLine({ packages: members, credit }) {
  const licences = new Set(members.map(name => {
    const found = packages.find(entry => entry.name === name);
    if (!found) throw new Error(`${name} no longer ships. Remove it from tools/licences/names.json.`);
    return found.licence;
  }));
  if (licences.size !== 1) throw new Error(`Credit ${members.join(', ')} on separate lines. Their licences differ.`);
  return withLicence(credit, [...licences][0]);
}

for (const { name } of packages) {
  if (!names.libraries.some(entry => entry.packages.includes(name))) {
    throw new Error(`Add ${name} to "libraries" in tools/licences/names.json.`);
  }
}
const thirdParty = assets.filter(asset => asset.licence !== ownWork);
for (const { path, licence, credit } of thirdParty) {
  if (!allowed.has(licence)) throw new Error(`${path}: ${licence} is not on the allow list.`);
  if (!credit) throw new Error(`${path}: a third-party asset needs a credit.`);
}
const kinds = new Set(assets.filter(asset => asset.licence === ownWork).map(asset => asset.kind));
// A font and its licence text share one credit.
const fonts = new Map(thirdParty.map(asset => [asset.credit.en, withLicence(asset.credit, asset.licence)]));

const sections = [
  { title: names.titles.people, lines: names.people },
  { title: names.titles.ownWork, lines: [...kinds].map(kind => named('ownWork', kind)) },
  { title: names.titles.fonts, lines: [...fonts.values()] },
  { title: names.titles.libraries, lines: names.libraries.map(libraryLine) },
  { title: names.titles.tools, lines: names.tools },
  { title: names.titles.references, lines: names.references },
  { lines: names.closing },
];
const text = JSON.stringify({ sections }, null, 2) + '\n';

if (!process.argv.includes('--check')) {
  await writeFile(target, text);
  console.log(`Wrote content/credits.json: ${sections.length} sections, ${sections.flatMap(section => section.lines).length} lines.`);
} else if (await readFile(target, 'utf8').catch(() => '') === text) {
  console.log('content/credits.json is up to date.');
} else {
  console.error('content/credits.json is out of date. Run node tools/licences/credits.mjs.');
  process.exitCode = 1;
}
