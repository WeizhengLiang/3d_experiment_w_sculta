import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { build, type Rolldown } from 'vite';
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { creditSections } from '../../../src/ui/ending/data';

type Asset = { path: string; kind: string; source: string; licence: string };
type Notice = { works: string[]; text: string };

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const mitTerms: string = json('tools/licences/notices.json').mitTerms.join('\n');
const mitText = (author: string) => `Copyright the ${author} authors\n\n${mitTerms}`;
const legalFile = (path: string) => readFileSync(path, 'utf8').replaceAll('\r\n', '\n').trim();
const apacheText = legalFile('node_modules/@dimforge/rapier3d-deterministic/LICENSE');
const apacheHeading = apacheText.slice(0, apacheText.indexOf('1. Definitions')).trim();
const bsdText = legalFile('node_modules/license-checker-rseidelsohn/LICENSE');
const iscText = `ISC Licence

Copyright Someone

Permission to use, copy, modify, and distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND SOMEONE DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS. IN NO EVENT SHALL SOMEONE BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM
LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR
OTHER TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR
PERFORMANCE OF THIS SOFTWARE.`;
const zlibText = `Copyright Someone

This software is provided 'as-is', without any express or implied warranty. In
no event will the authors be held liable for any damages arising from the use of
this software.

Permission is granted to anyone to use this software for any purpose, including
commercial applications, and to alter it and redistribute it freely, subject to
the following restrictions:

1. The origin of this software must not be misrepresented; you must not claim
   that you wrote the original software. If you use this software in a product,
   an acknowledgment in the product documentation would be appreciated but is
   not required.
2. Altered source versions must be plainly marked as such, and must not be
   misrepresented as being the original software.
3. This notice may not be removed or altered from any source distribution.`;
/** A complete text for every allowed licence, from a real file where the project has one. */
const completeTexts: Record<string, () => string> = {
  MIT: () => legalFile('node_modules/preact/LICENSE'),
  'Apache-2.0': () => apacheText,
  'BSD-2-Clause': () => bsdText.replace(/\* Neither[^]*?permission\./, ''),
  'BSD-3-Clause': () => bsdText,
  '0BSD': () => legalFile('node_modules/tslib/LICENSE.txt'),
  ISC: () => iscText,
  Zlib: () => zlibText,
  'MPL-2.0': () => legalFile('node_modules/@axe-core/playwright/LICENSE'),
  'OFL-1.1': () => legalFile('public/fonts/Kalam-OFL.txt'),
  'CC0-1.0': () => legalFile('tools/licences/terms/CC0-1.0.txt'),
};
const assets: Asset[] = json('assets/LICENSES.json').assets;
/** Follows links, as Vite does when it copies public/. Paths have forward slashes on every system, as in the manifest. */
const filesIn = (folder: string): string[] => readdirSync(folder).filter(name => name !== '.DS_Store').flatMap(name => {
  const path = `${folder}/${name}`;
  return statSync(path).isDirectory() ? filesIn(path) : [path];
});
const unlisted = (files: string[]) => files.filter(file => !assets.some(asset => asset.path === file));

function runFile(...args: string[]) {
  // A tool that hangs is stopped, and then has no status.
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { encoding: 'utf8', timeout: 20_000 });
  return { status, output: stdout + stderr };
}
const run = (script: string, ...args: string[]) => runFile('tools/licences/' + script, ...args);

function folder() {
  const root = mkdtempSync(join(tmpdir(), 'salt-licences-'));
  onTestFinished(() => rmSync(root, { recursive: true }));
  return root;
}

function write(root: string, path: string, data: object | string) {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), typeof data === 'string' ? data : JSON.stringify(data));
}

/** Writes a project with the given production dependencies. A null licence is declared but not installed. */
function project(licences: Record<string, string | null>, devLicences: Record<string, string> = {}) {
  const root = folder();
  const range = (names: object) => Object.fromEntries(Object.keys(names).map(name => [name, '1.0.0']));
  write(root, 'package.json', { name: 'test-game', version: '1.0.0', dependencies: range(licences), devDependencies: range(devLicences) });
  for (const [name, license] of Object.entries({ ...licences, ...devLicences })) {
    if (license !== null) write(root, `node_modules/${name}/package.json`, { name, version: '1.0.0', license });
  }
  return root;
}

/** Writes a project that credits these MIT packages and these assets. */
function creditsProject(packages: string[], assets: object[] = []) {
  const root = project(Object.fromEntries(packages.map(name => [name, 'MIT'])));
  for (const name of packages) write(root, `node_modules/${name}/LICENSE`, mitText(name));
  write(root, 'assets/LICENSES.json', { assets });
  write(root, 'tools/licences/names.json', {
    ...json('tools/licences/names.json'), libraries: packages.map(name => ({ packages: [name], credit: { en: name, 'zh-Hans': name } })),
  });
  write(root, 'tools/licences/notices.json', { ...json('tools/licences/notices.json'), embedded: [] });
  write(root, 'content/credits.json', {});
  return root;
}

/** Installs another package with the name and version of `shared`, as a fork or a second source does. */
function secondCopy(root: string, metadata: object) {
  write(root, 'node_modules/parent/package.json', { name: 'parent', version: '1.0.0', license: 'MIT', dependencies: { shared: '1.0.0' } });
  write(root, 'node_modules/parent/node_modules/shared/package.json', { name: 'shared', version: '1.0.0', ...metadata });
}

/** Writes npm's own record of the installed packages, which a tool can read in place of their files. */
const lock = (root: string, packages: object) =>
  write(root, 'node_modules/.package-lock.json', { name: 'test-game', version: '1.0.0', lockfileVersion: 3, packages });

/** Writes a project with one library under this licence, which has this licence file. */
function licensedProject(license: string, text: string) {
  const root = creditsProject(['other']);
  write(root, 'node_modules/other/package.json', { name: 'other', version: '1.0.0', license });
  const names = json(join(root, 'tools/licences/names.json'));
  write(root, 'tools/licences/names.json', { ...names, licences: { ...names.licences, [license]: { en: license, 'zh-Hans': license } } });
  write(root, 'node_modules/other/LICENSE', text);
  return root;
}

/** Puts these entries in notices.json, and a credit line for each in names.json. */
function embed(root: string, embedded: { work: string; [key: string]: string }[], credited = embedded) {
  write(root, 'tools/licences/notices.json', { ...json('tools/licences/notices.json'), embedded });
  const names = json(join(root, 'tools/licences/names.json'));
  names.libraries.push(...credited.map(({ work }) => ({ work, credit: { en: work, 'zh-Hans': work } })));
  write(root, 'tools/licences/names.json', names);
}

function generate(root: string) {
  const { status, output } = run('credits.mjs', root);
  expect(output).toContain('Wrote content/credits.json');
  expect(status).toBe(0);
  const { sections, notices }: { sections: { lines: { en: string }[] }[]; notices: Notice[] } = json(join(root, 'content/credits.json'));
  return { lines: sections.flatMap(section => section.lines.map(line => line.en)), notices };
}

it('reports an allowed licence for every production dependency of the game', () => {
  const { status, output } = run('report.mjs');
  expect(output).toContain('PASS');
  expect(status).toBe(0);
  for (const [name, version] of Object.entries(json('package.json').dependencies)) expect(output).toContain(`${name} | ${version}`);
  // Dependencies of dependencies ship too.
  expect(output).toContain('standardized-audio-context');
  expect(output).not.toContain('sculta-3d');
}, 30_000);

it('accepts the allowed licences and ignores development tools', () => {
  const allowed = ['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', '0BSD', 'ISC', 'Zlib', 'MPL-2.0', 'OFL-1.1', 'CC0-1.0',
    '(MIT OR GPL-3.0-only)', '(MIT AND Zlib)', '((MIT OR GPL-3.0-only) AND Zlib)', 'GPL-3.0-only AND Zlib OR MIT'];
  const root = project(Object.fromEntries(allowed.map((licence, i) => ['ok-' + i, licence])), { 'gpl-tool': 'GPL-3.0-or-later' });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('PASS');
  expect(status).toBe(0);
}, 30_000);

it.each([
  'GPL-3.0-only', 'AGPL-3.0-only', 'CC-BY-NC-4.0', 'UNLICENSED', 'SEE LICENSE IN terms.txt', '',
  '(MIT AND GPL-3.0-only)', '((MIT OR Zlib) AND GPL-3.0-only)', '(MIT OR Zlib) and (GPL-3.0-only)', 'MIT and GPL-3.0-only',
])('fails on a planted dependency with the licence "%s"', licence => {
  const { status, output } = run('report.mjs', project({ fine: 'MIT', planted: licence }));
  expect(output).toContain('FAIL');
  expect(output).toMatch(/planted@1\.0\.0/);
  expect(output).not.toMatch(/- fine@/);
  expect(status).toBe(1);
}, 30_000);

it('fails when one licence in an old-style list is not allowed', () => {
  const root = project({ planted: 'MIT' });
  write(root, 'node_modules/planted/package.json', {
    name: 'planted', version: '1.0.0', licenses: [{ type: '(MIT OR Zlib)' }, { type: 'GPL-3.0-only' }],
  });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- planted@1\.0\.0/);
  expect(status).toBe(1);
}, 30_000);

it.each([
  ['a licence', { license: 'GPL-3.0-only' }], ['an old-style list', { licenses: [{ type: 'GPL-3.0-only' }] }],
  ['a list beside an allowed licence', { license: 'MIT', licenses: [{ type: 'GPL-3.0-only' }] }],
])('fails when the lockfile says MIT and the package itself declares GPL-3.0-only in %s', (_, metadata) => {
  const root = project({ fine: 'MIT', planted: 'MIT' });
  write(root, 'node_modules/planted/package.json', { name: 'planted', version: '1.0.0', ...metadata });
  lock(root, { 'node_modules/fine': { version: '1.0.0', license: 'MIT' }, 'node_modules/planted': { version: '1.0.0', license: 'MIT' } });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- planted@1\.0\.0: .*GPL-3\.0-only/);
  expect(output).not.toMatch(/- fine/);
  expect(status).toBe(1);
}, 30_000);

it.each([[{ licenses: [{ type: 'MIT' }] }], [{ licenses: 'MIT' }], [{ license: { type: 'MIT' }, licenses: ['MIT'] }]])('accepts the old-style %j', metadata => {
  const root = project({ old: 'MIT' });
  write(root, 'node_modules/old/package.json', { name: 'old', version: '1.0.0', ...metadata });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('| old | 1.0.0 | MIT |');
  expect(status).toBe(0);
}, 30_000);

it('fails when a declared dependency is not installed', () => {
  const { status, output } = run('report.mjs', project({ fine: 'MIT', absent: null }));
  expect(output).toMatch(/absent.*not installed/);
  expect(status).toBe(1);
}, 30_000);

it('fails when a dependency of a dependency is not installed, unless it is optional', () => {
  const root = project({ parent: 'MIT' });
  const parent = {
    name: 'parent', version: '1.0.0', license: 'MIT', optionalDependencies: { extra: '1.0.0' },
    peerDependencies: { plugin: '1.0.0' }, peerDependenciesMeta: { plugin: { optional: true } },
  };
  write(root, 'node_modules/parent/package.json', parent);
  expect(run('report.mjs', root).status).toBe(0);
  write(root, 'node_modules/parent/package.json', { ...parent, dependencies: { child: '1.0.0' } });
  write(root, 'node_modules/child/package.json', { name: 'child', version: '1.0.0', license: 'MIT', dependencies: { grandchild: '1.0.0' } });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- grandchild: not installed.*child@1\.0\.0/);
  expect(output).not.toMatch(/- (extra|plugin|child)\b/);
  expect(status).toBe(1);
}, 30_000);

it.each([
  ['an optional dependency', { optionalDependencies: { both: '1.0.0' } }, 0],
  ['an optional peer', { peerDependencies: { both: '1.0.0' }, peerDependenciesMeta: { both: { optional: true } } }, 0],
  ['a dependency', { dependencies: { both: '1.0.0' } }, 1],
  ['a peer', { peerDependencies: { both: '1.0.0' } }, 1],
])('checks a development tool that is %s too, and lets only an optional one be absent', (_, lists, absent) => {
  const root = project({}, { both: 'MIT' });
  write(root, 'package.json', { name: 'test-game', version: '1.0.0', devDependencies: { both: '1.0.0' }, ...lists });
  expect(run('report.mjs', root).output).toContain('| both | 1.0.0 | MIT |');
  write(root, 'node_modules/both/package.json', { name: 'both', version: '1.0.0', license: 'GPL-3.0-only' });
  const planted = run('report.mjs', root);
  expect(planted.output).toMatch(/- both@1\.0\.0: GPL-3\.0-only/);
  expect(planted.status).toBe(1);
  rmSync(join(root, 'node_modules/both'), { recursive: true });
  const { status, output } = run('report.mjs', root);
  expect(output.includes('- both: not installed')).toBe(absent === 1);
  expect(status).toBe(absent);
}, 30_000);

it('fails when the checker leaves out an installed dependency', () => {
  const root = project({ fine: 'MIT' });
  write(root, 'node_modules/fine/package.json', { name: 'fine', version: '1.0.0', license: 'MIT', dependencies: { planted: '*' } });
  // The checker skips a package without a version.
  write(root, 'node_modules/planted/package.json', { name: 'planted', license: 'GPL-3.0-only' });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- planted/);
  expect(status).toBe(1);
}, 30_000);

it.each([
  ['a licence', { license: 'GPL-3.0-only' }], ['an old-style list', { licenses: [{ type: 'GPL-3.0-only' }] }], ['no licence', {}],
])('fails when a second copy of the same version declares %s that differs', (_, metadata) => {
  const root = project({ parent: 'MIT', shared: 'MIT' });
  secondCopy(root, metadata);
  // npm's own record of the installed packages leaves out old-style lists. The check must read the packages.
  lock(root, {
    'node_modules/parent': { version: '1.0.0', dependencies: { shared: '1.0.0' } },
    'node_modules/parent/node_modules/shared': { version: '1.0.0' },
    'node_modules/shared': { version: '1.0.0' },
  });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: its installed copies declare different licences/);
  expect(output).not.toMatch(/- parent/);
  expect(status).toBe(1);
}, 30_000);

it('fails when an alias installs the same version under another licence', () => {
  const root = project({ shared: 'MIT' });
  write(root, 'package.json', { name: 'test-game', version: '1.0.0', dependencies: { shared: '1.0.0', twin: 'npm:shared@1.0.0' } });
  // The checker reads the folders by name, so it reports only the first.
  write(root, 'node_modules/twin/package.json', { name: 'shared', version: '1.0.0', license: 'GPL-3.0-only' });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: .*GPL-3\.0-only/);
  expect(status).toBe(1);
}, 30_000);

it('fails when every copy declares the same licence that the lockfile hides', () => {
  const root = project({ parent: 'MIT', shared: 'MIT' });
  const metadata = { licenses: [{ type: 'GPL-3.0-only' }] };
  secondCopy(root, metadata);
  write(root, 'node_modules/shared/package.json', { name: 'shared', version: '1.0.0', ...metadata });
  lock(root, {
    'node_modules/parent': { version: '1.0.0', license: 'MIT', dependencies: { shared: '1.0.0' } },
    'node_modules/parent/node_modules/shared': { version: '1.0.0', license: 'MIT' },
    'node_modules/shared': { version: '1.0.0', license: 'MIT' },
  });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: GPL-3\.0-only/);
  expect(status).toBe(1);
}, 30_000);

// In the next two, the checker reports the copy below `parent`, and only the walk through the dependencies can find both.
it('finds two copies when the lockfile does not connect one to its parent', () => {
  const root = project({ parent: 'MIT', shared: 'GPL-3.0-only' });
  secondCopy(root, { license: 'MIT' });
  lock(root, {
    'node_modules/parent': { version: '1.0.0', license: 'MIT' },
    'node_modules/parent/node_modules/shared': { version: '1.0.0', license: 'MIT' },
    'node_modules/shared': { version: '1.0.0', license: 'MIT' },
  });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: .*GPL-3\.0-only/);
  expect(status).toBe(1);
}, 30_000);

it('finds two copies when a dependency is listed as a development tool too', () => {
  const root = project({ parent: 'MIT', shared: 'GPL-3.0-only' }, { shared: 'GPL-3.0-only' });
  secondCopy(root, { license: 'MIT' });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: .*GPL-3\.0-only/);
  expect(status).toBe(1);
}, 30_000);

it('does not take a dependency with the name and version of the game for the game itself', () => {
  const root = project({ fine: 'MIT' });
  write(root, 'package.json', { name: 'test-game', version: '1.0.0', dependencies: { fine: '1.0.0', twin: 'npm:test-game@1.0.0' } });
  write(root, 'node_modules/twin/package.json', { name: 'test-game', version: '1.0.0', license: 'GPL-3.0-only' });
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- test-game@1\.0\.0: GPL-3\.0-only/);
  expect(output).not.toMatch(/- fine/);
  expect(status).toBe(1);
}, 30_000);

it('accepts two copies of the same version under the same licence', () => {
  const root = project({ parent: 'MIT', shared: 'MIT' });
  secondCopy(root, { license: 'MIT' });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('PASS');
  expect(status).toBe(0);
}, 30_000);

it.each([
  [{ license: 'MIT OR ISC AND Zlib' }, { licenses: ['MIT OR ISC', 'Zlib'] }],
  [{ license: 'MIT OR ISC AND Zlib' }, { license: '(MIT OR ISC) AND Zlib' }],
  [{ license: 'MIT OR ISC' }, { licenses: ['MIT', 'ISC'] }],
])('fails when two copies group the same licences differently: %j and %j', (first, second) => {
  const root = project({ parent: 'MIT', shared: 'MIT' });
  write(root, 'node_modules/shared/package.json', { name: 'shared', version: '1.0.0', ...first });
  secondCopy(root, second);
  const { status, output } = run('report.mjs', root);
  expect(output).toMatch(/- shared@1\.0\.0: its installed copies declare different licences/);
  expect(status).toBe(1);
}, 30_000);

it('accepts two copies that write the same licences in different ways', () => {
  const root = project({ parent: 'MIT', shared: '(MIT OR ISC) AND Zlib' });
  secondCopy(root, { licenses: ['Zlib', '(ISC OR MIT)'] });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('| shared | 1.0.0 | ((ISC OR MIT) AND Zlib) |');
  expect(status).toBe(0);
}, 30_000);

it('lists every file in public/ in the asset manifest', () => {
  expect(unlisted(filesIn('public'))).toEqual([]);
  expect(unlisted(['public/assets/models/planted.glb'])).toEqual(['public/assets/models/planted.glb']);
});

it('finds public files behind links, because the build copies them too', () => {
  const root = folder();
  write(root, 'elsewhere/sounds/wind.mp3', 'sound');
  write(root, 'elsewhere/planted.woff2', 'font');
  write(root, 'public/fonts/own.woff2', 'font');
  symlinkSync(join(root, 'elsewhere/planted.woff2'), join(root, 'public/fonts/planted.woff2'));
  symlinkSync(join(root, 'elsewhere/sounds'), join(root, 'public/sounds'));
  expect(filesIn(`${root}/public`).sort()).toEqual(
    ['fonts/own.woff2', 'fonts/planted.woff2', 'sounds/wind.mp3'].map(path => `${root}/public/${path}`));
});

describe('the production build', () => {
  let output: Rolldown.RolldownOutput['output'];
  beforeAll(async () => {
    vi.stubEnv('NODE_ENV', 'production');
    // Vite puts small files inside the code. Turn that off, so that they count as assets too.
    const result = await build({ logLevel: 'error', build: { write: false, assetsInlineLimit: 0 } });
    vi.unstubAllEnvs();
    output = (result as Rolldown.RolldownOutput).output;
  }, 60_000);

  it('emits only assets that the manifest lists', () => {
    const files = output.flatMap(file => file.type === 'asset' && !/\.(css|html)$/.test(file.fileName)
      ? file.originalFileNames.length ? file.originalFileNames : [file.fileName] : []);
    // The licence report covers what a package brings, such as Rapier's WebAssembly.
    const shipped = files.filter(file => !file.startsWith('node_modules/'));
    expect(shipped).toContain('src/ui/loading/title-poster.avif');
    for (const id of ['title', 'hub', 'pump-house', 'caravan-stop', 'beacon-tower']) expect(shipped).toContain(`content/dioramas/${id}.json`);
    expect(unlisted(shipped)).toEqual([]);
  });

  it('carries the notice of every library', () => {
    const code = output.map(file => file.type === 'chunk' ? file.code : '').join('\n');
    const { notices }: { notices: Notice[] } = json('content/credits.json');
    // Quotes are escaped inside the code, so compare the lines without one.
    for (const { works, text } of notices) {
      for (const line of text.split('\n').filter(line => !/["'`\\]/.test(line))) expect(code.includes(line), `${works}: ${line}`).toBe(true);
    }
  });
});

it('gives each listed asset once, with a source that exists', () => {
  expect(new Set(assets.map(asset => asset.path)).size).toBe(assets.length);
  for (const { path, source } of assets) {
    expect(existsSync(path), path).toBe(true);
    expect(source.startsWith('https://') || existsSync(source), `${path}: ${source}`).toBe(true);
  }
  expect(new Set(assets.map(asset => asset.kind))).toEqual(new Set(['model', 'pieces', 'scene', 'track', 'image', 'font', 'sound']));
});

it('keeps content/credits.json up to date with the report, the manifest and the names', () => {
  const { status, output } = run('credits.mjs', '--check');
  expect(output).toContain('content/credits.json is up to date');
  expect(status).toBe(0);
}, 30_000);

it('includes the copyright, permission and licence texts that the libraries require', () => {
  const { notices }: { notices: Notice[] } = json('content/credits.json');
  const textFor = (name: string) => notices.filter(({ works }) => works.includes(name)).map(({ text }) => text).join('\n');
  for (const [name, version] of Object.entries(json('package.json').dependencies)) expect(textFor(name), `${name} ${version}`).not.toBe('');
  expect(textFor('three')).toMatch(/Copyright © 2010-\d+ three\.js authors[^]*Permission is hereby granted[^]*WITHOUT WARRANTY/);
  // Rapier's licence asks for a copy of itself, with the copyright notice at its end.
  expect(textFor('@dimforge/rapier3d-deterministic')).toMatch(/TERMS AND CONDITIONS[^]*You must give any other recipients[^]*Copyright 2020 Dimforge/);
  // These have no licence file of their own.
  for (const name of ['stats-gl', 'meshoptimizer decoder (in three)', 'MicroEvent (in tone)', 'Automation curves (in tone)']) {
    expect(textFor(name), name).toMatch(/Permission is hereby granted[^]*WITHOUT WARRANTY/);
  }
  // three.js took its noise functions from MaterialX, which has a licence of its own.
  expect(textFor('MaterialX (in three)')).toMatch(/project of the\s+\[Academy Software Foundation\][^]*TERMS AND CONDITIONS[^]*You must give any other recipients/);
});

it('takes every licence, copyright and notice file of a package', () => {
  const root = creditsProject(['one', 'two']);
  write(root, 'node_modules/one/NOTICE.txt', 'Notice of one\r\nSecond line\r\n');
  write(root, 'node_modules/two/LICENSE', mitText('one'));
  write(root, 'node_modules/two/index.js', 'code');
  expect(generate(root).notices).toEqual([
    { works: ['one'], text: mitText('one') + '\n\nNotice of one\nSecond line' },
    { works: ['two'], text: mitText('one') },
  ]);
}, 30_000);

it('takes the notice of every installed copy of the same version', () => {
  const root = creditsProject(['parent', 'shared']);
  secondCopy(root, { license: 'MIT' });
  write(root, 'node_modules/parent/node_modules/shared/LICENSE', mitText('fork'));
  expect(generate(root).notices.filter(({ works }) => works.includes('shared')).map(({ text }) => text).sort())
    .toEqual([mitText('fork'), mitText('shared')]);
  write(root, 'node_modules/parent/node_modules/shared/LICENSE', 'Copyright the fork authors');
  const { status, output } = run('credits.mjs', root);
  expect(output).toMatch(/shared \(MIT\) has no licence text/);
  expect(status).toBe(1);
}, 30_000);

it('refuses a package without a licence text, and an embedded notice that has changed', () => {
  const root = creditsProject(['silent']);
  rmSync(join(root, 'node_modules/silent/LICENSE'));
  const missing = run('credits.mjs', root);
  expect(missing.output).toMatch(/silent.*no licence text/);
  expect(missing.status).toBe(1);
  embed(root, [{ work: 'silent', licence: 'MIT', package: 'silent', file: 'package.json', notice: 'Copyright 2020 Someone' }], []);
  const changed = run('credits.mjs', root);
  expect(changed.output).toMatch(/Copyright 2020 Someone.*silent/);
  expect(changed.status).toBe(1);
}, 30_000);

it.each(['NOTICE.txt', 'COPYRIGHT', 'LICENSE'])('refuses a package whose only legal file is a %s without the licence terms', file => {
  const root = creditsProject(['silent']);
  rmSync(join(root, 'node_modules/silent/LICENSE'));
  write(root, 'node_modules/silent/' + file, 'Copyright 2020 Someone. MIT licence.');
  const { status, output } = run('credits.mjs', root);
  expect(output).toMatch(/silent \(MIT\) has no licence text/);
  expect(status).toBe(1);
}, 30_000);

it('keeps the notice file of a package whose licence terms come from notices.json', () => {
  const root = creditsProject(['silent']);
  rmSync(join(root, 'node_modules/silent/LICENSE'));
  write(root, 'node_modules/silent/NOTICE', 'Copyright 2020 Someone');
  embed(root, [{ work: 'silent', licence: 'MIT', package: 'silent', file: 'NOTICE', notice: 'Copyright 2020 Someone' }], []);
  expect(generate(root).notices).toEqual([
    { works: ['silent'], text: 'Copyright 2020 Someone' },
    { works: ['silent'], text: 'Copyright 2020 Someone\n\n' + mitTerms },
  ]);
}, 30_000);

it.each([
  ['everything after its first line', mitTerms.split('\n').slice(0, 1)],
  ['its conditions', mitTerms.split('\n').filter(line => !/^(The above|copies or)/.test(line))],
  ['its warranty disclaimer', mitTerms.slice(0, mitTerms.indexOf('THE SOFTWARE IS')).trim().split('\n')],
])('refuses an embedded notice when notices.json has lost %s', (_, truncated) => {
  const root = creditsProject(['silent']);
  rmSync(join(root, 'node_modules/silent/LICENSE'));
  write(root, 'node_modules/silent/NOTICE', 'Copyright 2020 Someone');
  embed(root, [{ work: 'silent', licence: 'MIT', package: 'silent', file: 'NOTICE', notice: 'Copyright 2020 Someone' }], []);
  // The project has its own copy of the tools, as the game does, so both read the same notices.json.
  cpSync('tools/licences', join(root, 'tools/licences'), { recursive: true, filter: path => !path.endsWith('.json') });
  symlinkSync(resolve('node_modules/license-checker-rseidelsohn'), join(root, 'node_modules/license-checker-rseidelsohn'));
  const credits = join(root, 'tools/licences/credits.mjs');
  expect(runFile(credits).output).toContain('Wrote content/credits.json');
  write(root, 'tools/licences/notices.json', { ...json(join(root, 'tools/licences/notices.json')), mitTerms: truncated });
  const { status, output } = runFile(credits);
  expect(output).toContain('silent: its notice does not have all the terms');
  expect(status).toBe(1);
}, 30_000);

it.each([
  ['Apache-2.0', 'Licensed under the Apache License, Version 2.0', apacheText],
  ['ISC', 'ISC licence', iscText],
  ['(MIT OR GPL-3.0-only)', 'GNU GENERAL PUBLIC LICENSE', mitTerms],
  ['(MIT AND Zlib)', mitTerms, mitTerms + '\n\n' + zlibText],
])('requires the terms of %s itself, not only its name', (license, named, terms) => {
  const root = licensedProject(license, named);
  expect(run('credits.mjs', root).output).toContain(`other (${license}) has no licence text`);
  write(root, 'node_modules/other/LICENSE', terms);
  expect(generate(root).notices).toEqual([{ works: ['other'], text: terms }]);
}, 30_000);

it.each([
  ['only its heading', apacheHeading],
  ['no last section', apacheText.replace(/ 9\. Accepting[^]*/, '')],
  ['no section on redistribution', apacheText.replace(/ 4\. Redistribution\.[^]*(?= 5\. Submission)/, '')],
])('refuses an Apache-2.0 file that has %s', (_, text) => {
  expect(text).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  expect(text.length).toBeLessThan(apacheText.length - 500);
  const { status, output } = run('credits.mjs', licensedProject('Apache-2.0', text));
  expect(output).toContain('other (Apache-2.0) has no licence text');
  expect(status).toBe(1);
}, 30_000);

it.each(Object.keys(completeTexts))('accepts the complete text of %s, and refuses its first half', license => {
  const text = completeTexts[license]();
  const root = licensedProject(license, text);
  expect(generate(root).notices).toEqual([{ works: ['other'], text }]);
  write(root, 'node_modules/other/LICENSE', text.slice(0, text.length / 2));
  const { status, output } = run('credits.mjs', root);
  expect(output).toContain(`other (${license}) has no licence text`);
  expect(status).toBe(1);
}, 30_000);

it.each<[string, string, string | RegExp, string]>([
  ['MIT', 'no conditions', /The above copyright[^]*?Software\./, ''],
  ['MIT', 'no warranty disclaimer', /THE SOFTWARE IS[^]*/, ''],
  ['MIT', 'a refusal', 'Permission is', 'No permission is'],
  ['MIT', 'a refusal over two lines', 'Permission is', 'This gives no\npermission is'],
  ['MIT', 'a refusal in a comment', 'Permission is', ' * There is NO\n * permission is'],
  ['MIT', 'a refusal after an address', 'Permission is', 'anne@example.no gives no permission is'],
  ['0BSD', 'no name', /THE AUTHOR/g, ''],
  ['0BSD', 'no name in one place', 'SHALL THE AUTHOR BE', 'SHALL BE'],
  ['0BSD', 'half a name', 'AND THE AUTHOR DISCLAIMS', 'AND THE DISCLAIMS'],
  ['0BSD', 'a refusal', 'Permission to use', 'No permission to use'],
  ['0BSD', 'no right to distribute', 'and/or distribute', 'but not distribute'],
  ['0BSD', 'no conjunction', 'and/or distribute', 'distribute'],
  ['0BSD', 'a statement for a name', 'AND THE AUTHOR DISCLAIMS', 'AND THE AUTHOR NEVER DISCLAIMS'],
  ['ISC', 'an exception for a name', 'SHALL SOMEONE BE', 'SHALL ANYONE EXCEPT SOMEONE BE'],
  ['ISC', 'a promise before a name', 'AND SOMEONE DISCLAIMS', 'AND SOMEONE WILL REPAIR IT AND SOMEONE DISCLAIMS'],
  ['ISC', 'a promise without a subject', 'AND SOMEONE DISCLAIMS', 'AND WILL WORK AND SOMEONE DISCLAIMS'],
  ['ISC', 'a liability', 'SHALL SOMEONE BE', 'SHALL ANYONE COMPLAIN AND SOMEONE WILL BE'],
  ['BSD-3-Clause', 'an exception for a name in small letters', 'its contributors', 'anyone except its contributors'],
  ['BSD-3-Clause', 'an exception after "Copyright Holder"', /Yahoo! Inc\.[^]*?its contributors/,
    'Copyright Holder nor the names of anyone, except Someone,'],
  ['BSD-3-Clause', 'an exception in one long line with the notice', /Inc\.\s+Redistribution[^]*?permission\./,
    bsdText.slice(bsdText.indexOf('Inc.'), bsdText.indexOf('THIS SOFTWARE')).trim().replace('its contributors', 'anyone, except Someone,').replace(/\s+/g, ' ')],
  ['BSD-2-Clause', 'no name', /PROVIDED BY[^]*?"AS IS"/, 'PROVIDED BY "AS IS"'],
  ['BSD-2-Clause', 'no end of a name', 'HOLDERS AND CONTRIBUTORS', 'HOLDERS AND'],
  ['BSD-2-Clause', 'no start of a name', 'THE COPYRIGHT HOLDERS AND CONTRIBUTORS', 'AND CONTRIBUTORS'],
  ['BSD-3-Clause', 'no name in its last condition', /Neither the name of[^]*?nor/, 'Neither the name of nor'],
  ['BSD-3-Clause', 'no subject', 'THIS SOFTWARE IS PROVIDED', 'THIS IS PROVIDED'],
  ['BSD-3-Clause', 'words for a list mark', /\* (?=Redistributions in binary)/, 'Only if you like: '],
  ['Zlib', 'words for a list mark', '2. Altered', 'Ignore this: Altered'],
  ['Apache-2.0', 'words for a list mark', '(b) You must', 'It is not true that You must'],
])('refuses a text of %s that has %s', (license, _, from, to) => {
  const text = completeTexts[license]();
  const changed = text.replace(from, to);
  expect(changed).not.toBe(text);
  const { status, output } = run('credits.mjs', licensedProject(license, changed));
  expect(output).toContain(`other (${license}) has no licence text`);
  expect(status).toBe(1);
}, 30_000);

it.each<[string, string, string | RegExp, string]>([
  ['0BSD', 'another conjunction', 'and/or distribute', 'and distribute'],
  ['ISC', 'a name in other letters', /SOMEONE/g, '梁伟 AND JOSÉ NÚÑEZ'],
  // The copyright line still names Yahoo or Someone in these, so only the terms show that this is a name.
  ['BSD-3-Clause', 'a holder named Will', /Yahoo! Inc\./gi, 'Will Smith'],
  ['BSD-3-Clause', 'a holder named May', /Yahoo! Inc\./gi, 'Theresa May'],
  ['0BSD', 'a holder named Will', /THE AUTHOR/g, 'Will Smith'],
  ['ISC', 'a holder named Will in capitals', /SOMEONE/g, 'WILL SMITH'],
  ['ISC', 'a holder named May in capitals', /SOMEONE/g, 'MAY CHEN'],
  // css-select, entities and other packages have this wording.
  ['BSD-2-Clause', 'no word for the software', /(?<=THIS\s+)SOFTWARE(?= IS PROVIDED|, EVEN)/g, ''],
  ['BSD-2-Clause', 'a long name', 'THE COPYRIGHT HOLDERS AND', 'THE REGENTS OF THE UNIVERSITY OF CALIFORNIA, THE COPYRIGHT HOLDERS AND'],
  ['BSD-3-Clause', 'no list marks', /^\s*\* /gm, ''],
  ['Apache-2.0', 'other list marks', /\(([a-d])\) (?=You must|If the)/g, 'ii. '],
])('accepts a text of %s that has %s', (license, _, from, to) => {
  const text = completeTexts[license]();
  const changed = text.replace(from, to);
  expect(changed).not.toBe(text);
  expect(generate(licensedProject(license, changed)).notices).toEqual([{ works: ['other'], text: changed }]);
}, 30_000);

it.each([
  'Will Smith', 'Theresa May', 'Mary Will Jones', 'J. May', 'Jane Doe and Can Yılmaz', 'The Will Smith Company', 'No Starch Press, Inc.', 'never-settle', 'Will',
])('accepts terms that name the copyright holder %s, but not a statement about that holder', holder => {
  const named = (line: string) => iscText.replace('Copyright Someone', () => line).replaceAll('SOMEONE', () => holder.toUpperCase());
  for (const line of [`Copyright (c) 2015-2020, ${holder}`, `Copyright 2020 ${holder}. All rights reserved.`, `COPYRIGHT © ${holder.toUpperCase()} <a@example.com>`]) {
    const root = licensedProject('ISC', named(line));
    expect(generate(root).notices).toEqual([{ works: ['other'], text: named(line) }]);
    for (const [from, to] of [['SHALL ', 'SHALL ANYONE EXCEPT '], [' DISCLAIMS', ' NEVER DISCLAIMS'], [' DISCLAIMS', ' WILL PAY AND SOMEONE DISCLAIMS']]) {
      const changed = named(line).replace(from, to);
      expect(changed).not.toBe(named(line));
      write(root, 'node_modules/other/LICENSE', changed);
      expect(run('credits.mjs', root).output, to).toContain('other (ISC) has no licence text');
    }
  }
}, 30_000);

it.each([
  'Copyright (c) Anne <anne@example.no>\n\n', 'Copyright (c) Anne, anne@example.no\n', 'Copyright (c) Anne (https://example.no)\n',
  'Copyright (c) Anne, https://example.no/\n', 'Copyright (c) example.no\n', 'COPYRIGHT ANNE@EXAMPLE.NO\n', 'Copyright (c) Kim No\n\n', ' * Copyright (c) Kim No\n *\n * ',
  'Is there a fee? No. ',
])('does not take the end of an earlier notice for a refusal: %j', before => {
  const text = before + mitTerms;
  expect(generate(licensedProject('MIT', text)).notices).toEqual([{ works: ['other'], text: text.trim() }]);
}, 30_000);

it('soon refuses a long file of incomplete notices, and finds a complete one after them', () => {
  const incomplete = bsdText.replace(/,?\s*EVEN IF ADVISED[^]*/, '');
  expect(incomplete).not.toBe(bsdText);
  const text = Array(200).fill(incomplete).join('\n\n');
  const root = licensedProject('BSD-3-Clause', text);
  const { status, output } = run('credits.mjs', root);
  expect(output).toContain('other (BSD-3-Clause) has no licence text');
  expect(status).toBe(1);
  write(root, 'node_modules/other/LICENSE', text + '\n\n' + bsdText);
  expect(generate(root).notices).toHaveLength(1);
}, 60_000);

it('has the terms of every licence on the allow list', () => {
  const [, list] = run('report.mjs', project({})).output.match(/^Allowed: (.*)\.$/m)!;
  expect(Object.keys(completeTexts).sort()).toEqual(list.split(', ').sort());
}, 30_000);

it('credits code inside a package under its own licence', () => {
  const root = creditsProject(['host']);
  const terms = 'Noise by Someone\n\n' + apacheText;
  const noise = { work: 'noise (in host)', licence: 'Apache-2.0', package: 'host', file: 'noise/DISCLAIMER.md' };
  write(root, 'node_modules/host/noise/DISCLAIMER.md', terms);
  embed(root, [noise], []);
  expect(run('credits.mjs', root).output).toMatch(/Add noise \(in host\) to "libraries"/);
  embed(root, [noise]);
  const { lines, notices } = generate(root);
  expect(lines).toContain('host (MIT licence)');
  expect(lines).toContain('noise (in host) (Apache License 2.0)');
  expect(notices).toContainEqual({ works: ['noise (in host)'], text: terms });
  for (const incomplete of ['Noise by Someone, under the Apache License', 'Noise by Someone\n\n' + apacheHeading]) {
    write(root, 'node_modules/host/noise/DISCLAIMER.md', incomplete);
    const { status, output } = run('credits.mjs', root);
    expect(output).toMatch(/noise \(in host\).*Apache-2\.0/);
    expect(status).toBe(1);
  }
}, 30_000);

it('credits the licence and the notice of every installed version', () => {
  const root = creditsProject(['parent', 'shared']);
  const nested = 'node_modules/parent/node_modules/shared/';
  write(root, 'node_modules/parent/package.json', { name: 'parent', version: '1.0.0', license: 'MIT', dependencies: { shared: '2.0.0' } });
  write(root, nested + 'package.json', { name: 'shared', version: '2.0.0', license: 'Apache-2.0' });
  write(root, nested + 'LICENSE', apacheText);
  const { lines, notices } = generate(root);
  expect(lines).toContain('shared (Apache License 2.0, MIT licence)');
  expect(lines).toContain('parent (MIT licence)');
  expect(notices.filter(({ works }) => works.includes('shared')).map(({ text }) => text).sort())
    .toEqual([mitText('shared'), apacheText].sort());
}, 30_000);

it('credits the same author once for each licence', () => {
  const credit = { en: 'Kalam', 'zh-Hans': '卡拉姆' };
  const font = (path: string, licence: string) => ({ path, kind: 'font', source: 'https://example.com', licence, credit });
  const { lines } = generate(creditsProject([], [font('a.woff2', 'MIT'), font('a.txt', 'OFL-1.1'), font('b.txt', 'OFL-1.1')]));
  expect(lines.filter(line => line.startsWith('Kalam'))).toEqual(['Kalam (MIT licence)', 'Kalam (SIL Open Font License 1.1)']);
}, 30_000);

it('credits a third-party asset under a title that fits its kind', () => {
  const asset = (kind: string, name: string) =>
    ({ path: name, kind, source: 'https://example.com', licence: 'MIT', credit: { en: name, 'zh-Hans': name } });
  const own = { path: 'own.glb', kind: 'model', source: 'own.sculta', licence: 'LicenseRef-Own-Work' };
  const root = creditsProject(['one'], [own, asset('font', 'letters'), asset('model', 'well'), asset('sound', 'wind')]);
  generate(root);
  const raw = json(join(root, 'content/credits.json'));
  for (const [language, titles] of Object.entries({ en: ['Fonts', 'Models', 'Sounds and music'], 'zh-Hans': ['字体', '模型', '声音'] })) {
    const sections = creditSections(raw, language)!;
    const titleOf = (name: string) => sections.filter(({ lines }) => lines.some(line => line.startsWith(name))).map(({ title }) => title);
    expect(['letters', 'well', 'wind'].map(titleOf), language).toEqual(titles.map(title => [title]));
  }
}, 30_000);

it('has a title in both languages for every kind of asset, and refuses a kind without one', () => {
  const { thirdParty }: { thirdParty: Record<string, Record<string, string>> } = json('tools/licences/names.json');
  expect(Object.keys(thirdParty).sort()).toEqual([...new Set(assets.map(asset => asset.kind))].sort());
  for (const language of ['en', 'zh-Hans']) {
    const titles = Object.values(thirdParty).map(title => title[language]);
    expect(new Set(titles).size, language).toBe(titles.length);
  }
  // The browser tests allow no English word in the Chinese game.
  for (const title of Object.values(thirdParty)) expect(title['zh-Hans']).toMatch(/^\p{Script=Han}+$/u);
  const film = { path: 'film.webm', kind: 'film', source: 'https://example.com', licence: 'MIT', credit: { en: 'Film', 'zh-Hans': '影片' } };
  const { status, output } = run('credits.mjs', creditsProject([], [film]));
  expect(output).toMatch(/Add film to "thirdParty"/);
  expect(status).toBe(1);
}, 30_000);

it('credits the people, tools, fonts and libraries in both languages', () => {
  const raw = json('content/credits.json');
  const english = creditSections(raw, 'en')!, chinese = creditSections(raw, 'zh-Hans')!;
  const lines = english.flatMap(section => section.lines).join('\n');
  for (const name of ['Weizheng Liang', 'Sculta', 'Blender', 'Kalam', 'Ma Shan Zheng', 'three.js', 'Rapier', 'Preact', 'zod',
    'Tone.js', 'ZzFX', 'Sentry', 'stats-gl']) expect(lines).toContain(name);
  expect(lines).toMatch(/^MaterialX .*\(Apache License 2\.0\)$/m);
  expect(chinese.map(section => section.lines.length)).toEqual(english.map(section => section.lines.length));
  // The browser tests allow no English word in the Chinese game (tests/e2e/localization, tests/e2e/case3).
  const text = chinese.flatMap(section => section.title ? [section.title, ...section.lines] : section.lines);
  expect(text.filter(line => /[A-Za-z]{3,}/.test(line) || !/\p{Script=Han}/u.test(line))).toEqual([]);
  // They also find the screen's own heading by its name, so no section may repeat it.
  expect(english.some(section => section.title?.includes(json('src/ui/strings.en.json').credits))).toBe(false);
  expect(chinese.some(section => section.title?.includes(json('src/ui/strings.zh-Hans.json').credits))).toBe(false);
});
