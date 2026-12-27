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
const word = /[\p{L}\p{M}\p{N}]+/gu;
/**
 * Only the words count, each with a space after it. Files differ in their line breaks, bullets, quotes and capitals.
 * Large letters come first, because some small letters share one: "Yılmaz" and "YILMAZ" are the same name.
 */
const wordsOf = text => (text.match(word) ?? []).map(found => found.toUpperCase().toLowerCase() + ' ').join('');

/** Words that deny, limit or state something. In the place of a name, they could turn the terms into their opposite. */
const limits = `no not nor none nobody nothing never neither cannot but except excepting excluding unless without
  than save apart only if when while until however although though`.split(/\s+/);
const verbs = 'be is am are was were been being do does did has have had can could may might must shall should will would'.split(' ');
const oneOf = words => `(?:${words.join('|')})`;
const has = words => text => new RegExp(`(?<!\\S)${oneOf(words)} `).test(text);
const [hasLimit, hasVerb] = [limits, verbs].map(has);
const plain = `(?!${oneOf([...limits, ...verbs])} )\\S+ `;

/** A copyright notice, up to the end of its line. The terms have the word too, and "(c)" can be a list mark. */
const notice = /(?:\bCopyright\b(?!\s+(?:[Hh]older|[Oo]wner|[Nn]otice))|©|\b(?:copyright|COPYRIGHT)\s+(?:\([cC]\)|\d)|\([cC]\)\s*\d)(.*)/g;
/** The end of its names: "All rights reserved", or a new sentence. The full stops in "J. May" and "Yahoo! Inc. and others" end nothing. */
const afterNames = /\s+(?:All|ALL|all)\s+(?:Rights|RIGHTS|rights)\s|(?<!(?<!\p{L})\p{L})\.\s+(?=\p{Lu})/u;
const capital = '\\p{Lu}[\\p{Ll}\\p{M}]+', verb = oneOf(verbs.map(name => name[0].toUpperCase() + name.slice(1)));
/** Two words that start with a capital, where one is like a verb: "Will Smith", "Theresa May". */
const person = new RegExp(`(?<!\\p{L})(?:${verb}\\s+${capital}|${capital}\\s+${verb})(?![\\p{L}\\p{M}])`, 'gu');

/**
 * The names with such a word that the text itself gives, so that its terms can repeat them: "No Starch Press" only from a
 * copyright notice, and "Will Smith" from any place that writes it with capitals.
 */
function namesIn(text) {
  const holders = [...text.matchAll(notice)].flatMap(([, line]) => line.split(afterNames)[0].split(/[,;&<>()]|\band\b/i))
    .map(name => wordsOf(name).replace(/^(?:(?:c|by|the|present|\d+) )+/, '')).filter(name => hasLimit(name) || hasVerb(name));
  const people = [...text.matchAll(person)].map(([name]) => wordsOf(name)).filter(name => !hasLimit(name));
  return [...new Set([...holders, ...people])];
}

/**
 * The places in the terms where files differ: {mark} is a list number or nothing, {name} is a complete name, and {a|b} is
 * one of these wordings, or nothing in {a|}. None can take many words, so the search never tries one notice against the
 * end of another.
 */
function placesFor(names) {
  const isWord = name => /^\S+ $/.test(name);
  // Each of these fills the whole place. A statement has a subject before its verb, so "will smith" is a name in any text.
  const whole = [...names.filter(isWord), `(?:will|may|can) (?:(?!(?:and|or) )${plain}){1,2}`];
  const parts = [...names.filter(name => !isWord(name)), plain];
  return {
    mark: '(?:(?:\\d{1,2}|[a-z]|[ivx]{1,4}) )?',
    name: `(?:(?:the )?${oneOf(whole)}|(?!(?:and|or|of) )${oneOf(parts)}{1,20}(?<! (?:the|and|or|of|its|any) ))`,
  };
}
/** Finds the places in the words of a text that have all of these terms, in order. */
const matcher = (terms, places) => new RegExp('(?<!\\S)' + terms.split(/\{(.*?)\}/)
  .map((part, i) => i % 2 ? places[part] ?? oneOf(part.split('|').map(wordsOf)) : wordsOf(part)).join(''), 'g');

/**
 * Whether "no" or "not" comes directly before this word of the text, as in "No permission is granted". The end of an address,
 * such as anne@example.no, refuses nothing, and neither does a word before a full stop, a closing bracket or an empty line.
 */
function refused(text, words, i) {
  const before = words[i - 1];
  if (!before || !/^not?$/i.test(before[0])) return false;
  const [start] = text.slice(0, before.index).match(/\S*$/);
  const isAddress = /@|:\/\//.test(start) || before[0] === 'no' && /\S\.$/.test(start);
  const between = text.slice(before.index + before[0].length, words[i].index);
  return !isAddress && !/^[.!?;)\]}>]|\n[^\p{L}\p{M}\p{N}\n]*\n/u.test(between);
}

/**
 * The allow list of issue #30, as SPDX ids. "BSD" covers the forms without an advertising clause.
 * Each has its complete terms, from the SPDX licence list. They leave out the title, the copyright lines
 * and Apache's appendix, which are not terms. The MIT terms in notices.json go into the credits, so they are checked too.
 */
export const allowed = new Map();
for (const id of ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0']) {
  allowed.set(id, await read(`terms/${id}.txt`));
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
  const found = [...text.matchAll(word)], words = wordsOf(text), places = placesFor(namesIn(text));
  const isComplete = id => [...words.matchAll(matcher(allowed.get(id), places))]
    .some(({ index }) => !refused(text, found, words.slice(0, index).split(' ').length - 1));
  return licences.every(licence => isAllowed(licence, isComplete));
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
