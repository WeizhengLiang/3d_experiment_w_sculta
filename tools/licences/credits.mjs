// Writes content/credits.json from the licence report, the licence files of the packages,
// assets/LICENSES.json, names.json and notices.json.
//   node tools/licences/credits.mjs [--check] [project folder]
// With --check it writes nothing, and exits 1 if the file is out of date.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { allowed, hasTerms, readPackages } from './packages.mjs';

const ownWork = 'LicenseRef-Own-Work';
const root = process.argv.slice(2).find(arg => arg !== '--check') ?? fileURLToPath(new URL('../../', import.meta.url));
const target = join(root, 'content/credits.json');
const json = async path => JSON.parse(await readFile(join(root, path), 'utf8'));

const names = await json('tools/licences/names.json');
const { mitTerms, embedded } = await json('tools/licences/notices.json');
const { assets } = await json('assets/LICENSES.json');
const { packages, failures } = await readPackages(root);
if (failures.length) throw new Error('The licence report fails:\n' + failures.join('\n'));

function named(table, key) {
  if (!Object.hasOwn(names[table], key)) throw new Error(`Add ${key} to "${table}" in tools/licences/names.json.`);
  return names[table][key];
}

function withLicences(credit, licences) {
  const list = licences.map(licence => named('licences', licence));
  return {
    en: `${credit.en} (${list.map(name => name.en).join(', ')})`,
    'zh-Hans': `${credit['zh-Hans']}（${list.map(name => name['zh-Hans']).join('、')}）`,
  };
}

/** Every version of a package. Two versions can ship together, under different licences. */
function versionsOf(name) {
  const versions = packages.filter(entry => entry.name === name);
  if (!versions.length) throw new Error(`${name} no longer ships. Remove it from names.json and notices.json in tools/licences.`);
  return versions;
}

function libraryLine({ packages: members, work, credit }) {
  if (work) {
    const entry = embedded.find(entry => entry.work === work);
    if (!entry) throw new Error(`${work} is not in "embedded" in tools/licences/notices.json. Remove its line from names.json.`);
    return withLicences(credit, [entry.licence]);
  }
  const [licences, ...others] = members.map(name => [...new Set(versionsOf(name).map(entry => entry.licence))].sort());
  if (others.some(other => other.join() !== licences.join())) {
    throw new Error(`Credit ${members.join(', ')} on separate lines. Their licences differ.`);
  }
  return withLicences(credit, licences);
}

/** The copyright, permission and licence texts that must travel with the game, each with the works that it covers. */
async function readNotices() {
  const texts = new Map();
  const add = (work, text) => texts.set(text, (texts.get(text) ?? new Set()).add(work));
  const read = async path => (await readFile(path, 'utf8')).replaceAll('\r\n', '\n').trim();
  for (const { name, licence, licences, paths } of packages) {
    for (const path of paths) {
      const files = (await readdir(path, { withFileTypes: true }))
        .filter(entry => entry.isFile() && /^(licen[sc]e|copying|copyright|notice)/i.test(entry.name)).map(entry => entry.name).sort();
      const text = (await Promise.all(files.map(file => read(join(path, file))))).join('\n\n');
      if (text) add(name, text);
      // A NOTICE or COPYRIGHT file can add to the licence terms, but seldom has them.
      if (!hasTerms(licences, text) && !embedded.some(entry => entry.work === name && entry.licence === licence)) {
        throw new Error(`${name} (${licence}) has no licence text with all of its terms. Add it to "embedded" in tools/licences/notices.json.`);
      }
    }
  }
  for (const { work, licence, package: name, file, notice } of embedded) {
    for (const path of versionsOf(name).flatMap(entry => entry.paths)) {
      const source = await read(join(path, file));
      if (notice && !source.includes(notice)) {
        throw new Error(`"${notice}" is no longer in ${name}/${file}. Update tools/licences/notices.json.`);
      }
      const text = notice ? [notice, '', ...mitTerms].join('\n') : source;
      if (!hasTerms([licence], text)) throw new Error(`${work}: its notice does not have all the terms of an allowed licence (${licence}).`);
      add(work, text);
    }
  }
  return [...texts].map(([text, works]) => ({ works: [...works], text }));
}

for (const { name } of packages) {
  if (!names.libraries.some(entry => entry.packages?.includes(name))) {
    throw new Error(`Add ${name} to "libraries" in tools/licences/names.json.`);
  }
}
for (const { work } of embedded) {
  // A package without a licence file has its line already.
  if (!names.libraries.some(entry => entry.work === work || entry.packages?.includes(work))) {
    throw new Error(`Add ${work} to "libraries" in tools/licences/names.json.`);
  }
}
const thirdParty = assets.filter(asset => asset.licence !== ownWork);
for (const { path, licence, credit } of thirdParty) {
  if (!allowed.has(licence)) throw new Error(`${path}: ${licence} is not on the allow list.`);
  if (!credit) throw new Error(`${path}: a third-party asset needs a credit.`);
}
const kinds = new Set(assets.filter(asset => asset.licence === ownWork).map(asset => asset.kind));
/** A font and its licence text share one credit. The same credit under another licence stays a line of its own. */
function assetLines(list) {
  return [...new Map(list.map(asset => withLicences(asset.credit, [asset.licence])).map(line => [JSON.stringify(line), line])).values()];
}

const sections = [
  { title: names.titles.people, lines: names.people },
  { title: names.titles.ownWork, lines: [...kinds].map(kind => named('ownWork', kind)) },
  ...Object.entries(Object.groupBy(thirdParty, asset => asset.kind))
    .map(([kind, list]) => ({ title: named('thirdParty', kind), lines: assetLines(list) })),
  { title: names.titles.libraries, lines: names.libraries.map(libraryLine) },
  { title: names.titles.tools, lines: names.tools },
  { title: names.titles.references, lines: names.references },
  { lines: names.closing },
];
// The credits screen shows the sections. The game's code includes this whole file, so the notices ship with every copy.
const notices = await readNotices();
const text = JSON.stringify({ sections, notices }, null, 2) + '\n';

if (!process.argv.includes('--check')) {
  await writeFile(target, text);
  const lines = sections.flatMap(section => section.lines);
  console.log(`Wrote content/credits.json: ${sections.length} sections, ${lines.length} lines, ${notices.length} notices.`);
} else if (await readFile(target, 'utf8').catch(() => '') === text) {
  console.log('content/credits.json is up to date.');
} else {
  console.error('content/credits.json is out of date. Run node tools/licences/credits.mjs.');
  process.exitCode = 1;
}
