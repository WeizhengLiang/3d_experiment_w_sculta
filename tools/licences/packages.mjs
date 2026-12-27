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

const bsdTerms = 'redistribution and use in source and binary forms, with or without modification, are permitted';
const iscTerms = 'distribute this software for any purpose with or without fee is hereby granted';
/**
 * The allow list of issue #30, as SPDX ids. "BSD" covers the forms without an advertising clause.
 * Each has words that its full text contains, and that a notice which only names the licence does not.
 */
export const allowed = new Map([
  ['MIT', 'to any person obtaining a copy of this software and associated documentation files'],
  ['Apache-2.0', 'terms and conditions for use, reproduction, and distribution'],
  ['BSD-2-Clause', bsdTerms], ['BSD-3-Clause', bsdTerms], ['0BSD', iscTerms], ['ISC', iscTerms],
  ['Zlib', 'altered source versions must be plainly marked as such'],
  ['MPL-2.0', 'covered software is provided under this license on an'],
  ['OFL-1.1', 'to any person obtaining a copy of the font software'],
  ['CC0-1.0', 'affirmer hereby overtly, fully, permanently, irrevocably and unconditionally waives'],
]);

function accepts({ conjunction, left, right, license, plus, exception }, test) {
  if (conjunction === 'or') return accepts(left, test) || accepts(right, test);
  if (conjunction === 'and') return accepts(left, test) && accepts(right, test);
  return allowed.has(license) && !plus && !exception && test(license);
}

/** Anything unclear fails, such as a licence that the checker guessed from a file, which ends in "*". */
function isAllowed(licence, test = () => true) {
  try {
    return accepts(parseLicence(licence), test);
  } catch {
    return false;
  }
}

/** Whether a text has the terms of these licences, and not only their names or a copyright line. Every licence must be allowed. */
export function hasTerms(licences, text) {
  const words = text.replace(/\s+/g, ' ').toLowerCase();
  return licences.every(licence => isAllowed(licence, id => words.includes(allowed.get(id))));
}

/**
 * Follows every dependency to find what the checker hides without a warning: a package that it cannot find or name,
 * and a second copy of the same name and version, of which it reports only one.
 */
async function readInstalled(root, found) {
  const game = await new Arborist({ path: root }).loadActual();
  const gaps = [];
  const folders = new Map();
  const shipped = new Set([game]);
  for (const node of shipped) { // The loop also visits the packages that it adds.
    const id = `${node.packageName}@${node.version}`;
    if (node !== game) folders.set(id, [...folders.get(id) ?? [], node.path]);
    if (node !== game && !found[id]) gaps.push(`${node.name}: the checker did not report it, so its licence is unknown`);
    for (const edge of node.edgesOut.values()) {
      if (edge.dev) continue;
      if (edge.to) shipped.add(edge.to.target);
      else if (edge.missing) gaps.push(`${edge.name}: not installed, so its licence is unknown (needed by ${id})`);
    }
  }
  for (const [id, paths] of folders) {
    // Read the packages again. Arborist can take its data from npm's lock file, which leaves out old-style licence lists.
    const declared = new Set(await Promise.all(paths.map(async path => {
      const { license, licenses } = (await PackageJson.load(path)).content;
      return JSON.stringify(license ?? licenses ?? 'UNKNOWN');
    })));
    if (declared.size > 1) gaps.push(`${id}: its installed copies declare different licences (${[...declared].join(', ')})`);
  }
  return { gaps, folders };
}

export async function readPackages(root) {
  const project = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  const found = await promisify(init)({ start: root, production: true });
  const { gaps, folders } = await readInstalled(root, found);
  delete found[`${project.name}@${project.version}`]; // The game itself.
  const packages = Object.entries(found).map(([id, info]) => {
    const licences = [info.licenses ?? 'UNKNOWN'].flat();
    return {
      name: id.slice(0, id.lastIndexOf('@')),
      version: id.slice(id.lastIndexOf('@') + 1),
      licence: licences.join(' AND '),
      licences,
      allowed: licences.every(licence => isAllowed(licence)),
      repository: info.repository ?? '',
      paths: folders.get(id) ?? [info.path],
    };
  });
  const failures = [
    ...packages.filter(entry => !entry.allowed).map(entry => `${entry.name}@${entry.version}: ${entry.licence} is not on the allow list`),
    ...gaps,
  ];
  return { project, packages, failures };
}
