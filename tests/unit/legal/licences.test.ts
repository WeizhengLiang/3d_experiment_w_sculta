import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { build, type Rolldown } from 'vite';
import { beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { creditSections } from '../../../src/ui/ending/data';

type Asset = { path: string; kind: string; source: string; licence: string };
type Notice = { works: string[]; text: string };

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const mitTerms: string = json('tools/licences/notices.json').mitTerms.join('\n');
const mitText = (author: string) => `Copyright the ${author} authors\n\n${mitTerms}`;
const assets: Asset[] = json('assets/LICENSES.json').assets;
/** Follows links, as Vite does when it copies public/. Paths have forward slashes on every system, as in the manifest. */
const filesIn = (folder: string): string[] => readdirSync(folder).filter(name => name !== '.DS_Store').flatMap(name => {
  const path = `${folder}/${name}`;
  return statSync(path).isDirectory() ? filesIn(path) : [path];
});
const unlisted = (files: string[]) => files.filter(file => !assets.some(asset => asset.path === file));

function run(script: string, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['tools/licences/' + script, ...args], { encoding: 'utf8' });
  return { status, output: stdout + stderr };
}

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
  write(root, 'node_modules/.package-lock.json', { name: 'test-game', version: '1.0.0', lockfileVersion: 3, packages: {
    'node_modules/parent': { version: '1.0.0', dependencies: { shared: '1.0.0' } },
    'node_modules/parent/node_modules/shared': { version: '1.0.0' },
    'node_modules/shared': { version: '1.0.0' },
  } });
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

it('accepts two copies of the same version under the same licence', () => {
  const root = project({ parent: 'MIT', shared: 'MIT' });
  secondCopy(root, { license: 'MIT' });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('PASS');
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
  ['Apache-2.0', 'Licensed under the Apache License, Version 2.0', 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION'],
  ['ISC', 'ISC licence', 'Permission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted'],
  ['(MIT OR GPL-3.0-only)', 'GNU GENERAL PUBLIC LICENSE', mitTerms],
  ['(MIT AND Zlib)', mitTerms, mitTerms + '\nAltered source versions must be plainly marked as such'],
])('requires the terms of %s itself, not only its name', (license, named, terms) => {
  const root = creditsProject(['other']);
  write(root, 'node_modules/other/package.json', { name: 'other', version: '1.0.0', license });
  const names = json(join(root, 'tools/licences/names.json'));
  write(root, 'tools/licences/names.json', { ...names, licences: { ...names.licences, [license]: { en: license, 'zh-Hans': license } } });
  write(root, 'node_modules/other/LICENSE', named);
  expect(run('credits.mjs', root).output).toContain(`other (${license}) has no licence text`);
  write(root, 'node_modules/other/LICENSE', terms);
  expect(generate(root).notices).toEqual([{ works: ['other'], text: terms }]);
}, 30_000);

it('credits code inside a package under its own licence', () => {
  const root = creditsProject(['host']);
  const terms = 'Noise by Someone\n\nTERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION';
  const noise = { work: 'noise (in host)', licence: 'Apache-2.0', package: 'host', file: 'noise/DISCLAIMER.md' };
  write(root, 'node_modules/host/noise/DISCLAIMER.md', terms);
  embed(root, [noise], []);
  expect(run('credits.mjs', root).output).toMatch(/Add noise \(in host\) to "libraries"/);
  embed(root, [noise]);
  const { lines, notices } = generate(root);
  expect(lines).toContain('host (MIT licence)');
  expect(lines).toContain('noise (in host) (Apache License 2.0)');
  expect(notices).toContainEqual({ works: ['noise (in host)'], text: terms });
  write(root, 'node_modules/host/noise/DISCLAIMER.md', 'Noise by Someone, under the Apache License');
  const { status, output } = run('credits.mjs', root);
  expect(output).toMatch(/noise \(in host\).*Apache-2\.0/);
  expect(status).toBe(1);
}, 30_000);

it('credits the licence and the notice of every installed version', () => {
  const root = creditsProject(['parent', 'shared']);
  const nested = 'node_modules/parent/node_modules/shared/';
  write(root, 'node_modules/parent/package.json', { name: 'parent', version: '1.0.0', license: 'MIT', dependencies: { shared: '2.0.0' } });
  write(root, nested + 'package.json', { name: 'shared', version: '2.0.0', license: 'Apache-2.0' });
  const apache = 'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION';
  write(root, nested + 'LICENSE', apache);
  const { lines, notices } = generate(root);
  expect(lines).toContain('shared (Apache License 2.0, MIT licence)');
  expect(lines).toContain('parent (MIT licence)');
  expect(notices.filter(({ works }) => works.includes('shared')).map(({ text }) => text).sort())
    .toEqual([mitText('shared'), apache]);
}, 30_000);

it('credits the same author once for each licence', () => {
  const credit = { en: 'Kalam', 'zh-Hans': '卡拉姆' };
  const font = (path: string, licence: string) => ({ path, kind: 'font', source: 'https://example.com', licence, credit });
  const { lines } = generate(creditsProject([], [font('a.woff2', 'MIT'), font('a.txt', 'OFL-1.1'), font('b.txt', 'OFL-1.1')]));
  expect(lines.filter(line => line.startsWith('Kalam'))).toEqual(['Kalam (MIT licence)', 'Kalam (SIL Open Font License 1.1)']);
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
