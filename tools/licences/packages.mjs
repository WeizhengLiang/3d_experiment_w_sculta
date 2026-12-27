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
/** Only the words count, each with a space after it. Files differ in their line breaks, bullets, quotes and capitals. */
const wordsOf = text => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map(word => word + ' ').join('');
/** Words that deny, limit or state something. No name has them, so a name cannot turn the terms into their opposite. */
const notInNames = `no not nor none nobody nothing never neither cannot but except excepting excluding unless without
  than save apart only if when while until however although though be is are am was were been being
  do does did has have had can could may might must shall should will would`.split(/\s+/).join('|');
/**
 * The places in the terms where files differ: {mark} is a list number or nothing, {name} is a complete name, and {a|b} is
 * one of these wordings, or nothing in {a|}. None can take many words, so the search never tries one notice against the
 * end of another.
 */
const places = {
  mark: '(?:(?:\\d{1,2}|[a-z]|[ivx]{1,4}) )?',
  name: `(?!(?:and|or|of) )(?:(?!(?:${notInNames}) )\\S+ ){1,20}(?<! (?:the|and|or|of|its|any) )`,
};
/** Finds a text that has all of these terms, in order, with no word before them that denies them. */
const matcher = terms => new RegExp('(?<!\\S)(?<!(?<!\\S)(?:no|not) )' + terms.split(/\{(.*?)\}/)
  .map((part, i) => i % 2 ? places[part] ?? `(?:${part.split('|').map(wordsOf).join('|')})` : wordsOf(part)).join(''));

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

/** Text that is not an SPDX expression counts as one licence with that name, which no allow list has. */
function parsed(licence) {
  try {
    return parseLicence(licence);
  } catch {
    return { license: licence };
  }
}

/** The members of "A AND B AND C", or of the same with OR. */
const membersOf = (tree, conjunction) =>
  tree.conjunction === conjunction ? [tree.left, tree.right].flatMap(side => membersOf(side, conjunction)) : [spelled(tree)];

/** One spelling for each expression, whatever the order of its members. The brackets keep each group apart. */
function spelled(tree) {
  const { conjunction, license, plus, exception } = tree;
  if (!conjunction) return license + (plus ? '+' : '') + (exception ? ' WITH ' + exception : '');
  const members = [...new Set(membersOf(tree, conjunction))].sort();
  return members.length > 1 ? `(${members.join(` ${conjunction.toUpperCase()} `)})` : members[0];
}

/** All of these licences as one expression. */
const joined = licences => spelled(licences.map(parsed).reduce((left, right) => ({ conjunction: 'and', left, right })));

/** Anything unclear fails, such as a licence that is not an SPDX expression. */
const isAllowed = (licence, test = () => true) => accepts(parsed(licence), test);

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
    // Arborist lets the list of development tools hide that a package is in another list too, and whether it is optional there.
    const { devDependencies, ...production } = node.package;
    if (devDependencies) node.package = production;
    const id = `${node.packageName}@${node.version}`;
    if (node !== game) {
      installed.set(id, [...installed.get(id) ?? [], { path: node.path, licences: await declaredLicences(node.path) }]);
      if (!found[id]) gaps.push(`${node.name}: the checker did not report it, so check ${id} by hand`);
    }
    for (const edge of node.edgesOut.values()) {
      if (edge.to) shipped.add(edge.to.target);
      else if (edge.missing) gaps.push(`${edge.name}: not installed, so its licence is unknown (needed by ${id})`);
    }
  }
  for (const id of Object.keys(found)) {
    if (!installed.has(id)) gaps.push(`${id}: the checker reported it, but no dependency leads to it`);
  }
  for (const [id, copies] of installed) {
    const declared = new Set(copies.map(({ licences }) => joined(licences)));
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
      licence: licences.length > 1 ? joined(licences) : licences[0],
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
