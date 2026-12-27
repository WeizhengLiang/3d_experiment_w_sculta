import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { creditSections } from '../../../src/ui/ending/data';

type Asset = { path: string; kind: string; source: string; licence: string };

const json = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const assets: Asset[] = json('assets/LICENSES.json').assets;
const filesIn = (folder: string) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name !== '.DS_Store').map(entry => join(entry.parentPath, entry.name));
const unlisted = (files: string[]) => files.filter(file => !assets.some(asset => asset.path === file));

function run(script: string, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, ['tools/licences/' + script, ...args], { encoding: 'utf8' });
  return { status, output: stdout + stderr };
}

/** Writes a project with the given production dependencies. A null licence is declared but not installed. */
function project(licences: Record<string, string | null>, devLicences: Record<string, string> = {}) {
  const root = mkdtempSync(join(tmpdir(), 'salt-licences-'));
  onTestFinished(() => rmSync(root, { recursive: true }));
  const write = (path: string, data: object) => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), JSON.stringify(data));
  };
  const range = (names: object) => Object.fromEntries(Object.keys(names).map(name => [name, '1.0.0']));
  write('package.json', { name: 'test-game', version: '1.0.0', dependencies: range(licences), devDependencies: range(devLicences) });
  for (const [name, license] of Object.entries({ ...licences, ...devLicences })) {
    if (license !== null) write(`node_modules/${name}/package.json`, { name, version: '1.0.0', license });
  }
  return root;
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
    '(MIT OR GPL-3.0-only)', '(MIT AND Zlib)'];
  const root = project(Object.fromEntries(allowed.map((licence, i) => ['ok-' + i, licence])), { 'gpl-tool': 'GPL-3.0-or-later' });
  const { status, output } = run('report.mjs', root);
  expect(output).toContain('PASS');
  expect(status).toBe(0);
}, 30_000);

it.each([
  'GPL-3.0-only', 'AGPL-3.0-only', 'CC-BY-NC-4.0', 'UNLICENSED', 'SEE LICENSE IN terms.txt', '',
  '(MIT AND GPL-3.0-only)', '((MIT OR Zlib) AND GPL-3.0-only)',
])('fails on a planted dependency with the licence "%s"', licence => {
  const { status, output } = run('report.mjs', project({ fine: 'MIT', planted: licence }));
  expect(output).toContain('FAIL');
  expect(output).toMatch(/planted@1\.0\.0/);
  expect(output).not.toMatch(/- fine@/);
  expect(status).toBe(1);
}, 30_000);

it('fails when a declared dependency is not installed', () => {
  const { status, output } = run('report.mjs', project({ fine: 'MIT', absent: null }));
  expect(output).toMatch(/absent.*not installed/);
  expect(status).toBe(1);
}, 30_000);

it('lists every file in public/ in the asset manifest', () => {
  expect(unlisted(filesIn('public'))).toEqual([]);
  expect(unlisted(['public/assets/models/planted.glb'])).toEqual(['public/assets/models/planted.glb']);
});

it('lists every picture, font and sound that the source imports', () => {
  const files = filesIn('src');
  const code = files.filter(file => /\.(tsx?|css)$/.test(file)).map(file => readFileSync(file, 'utf8')).join('\n');
  const media = files.filter(file => /\.(avif|webp|png|jpe?g|gif|svg|woff2?|ttf|otf|mp3|ogg|wav|m4a|opus|glb|gltf)$/i.test(file));
  const shipped = media.filter(file => code.includes(basename(file)));
  expect(shipped).toContain('src/ui/loading/title-poster.avif');
  expect(unlisted(shipped)).toEqual([]);
});

it('gives each listed asset once, with a source that exists', () => {
  expect(new Set(assets.map(asset => asset.path)).size).toBe(assets.length);
  for (const { path, source } of assets) {
    expect(existsSync(path), path).toBe(true);
    expect(source.startsWith('https://') || existsSync(source), `${path}: ${source}`).toBe(true);
  }
  expect(new Set(assets.map(asset => asset.kind))).toEqual(new Set(['model', 'pieces', 'track', 'image', 'font', 'sound']));
});

it('keeps content/credits.json up to date with the report, the manifest and the names', () => {
  const { status, output } = run('credits.mjs', '--check');
  expect(output).toContain('content/credits.json is up to date');
  expect(status).toBe(0);
}, 30_000);

it('credits the people, tools, fonts and libraries in both languages', () => {
  const raw = json('content/credits.json');
  const english = creditSections(raw, 'en')!, chinese = creditSections(raw, 'zh-Hans')!;
  const lines = english.flatMap(section => section.lines).join('\n');
  for (const name of ['Weizheng Liang', 'Sculta', 'Blender', 'Kalam', 'Ma Shan Zheng', 'three.js', 'Rapier', 'Preact', 'zod',
    'Tone.js', 'ZzFX', 'Sentry', 'stats-gl']) expect(lines).toContain(name);
  expect(chinese.map(section => section.lines.length)).toEqual(english.map(section => section.lines.length));
  // The browser tests allow no English word in the Chinese game (tests/e2e/localization, tests/e2e/case3).
  const text = chinese.flatMap(section => section.title ? [section.title, ...section.lines] : section.lines);
  expect(text.filter(line => /[A-Za-z]{3,}/.test(line) || !/\p{Script=Han}/u.test(line))).toEqual([]);
  // They also find the screen's own heading by its name, so no section may repeat it.
  expect(english.some(section => section.title?.includes(json('src/ui/strings.en.json').credits))).toBe(false);
  expect(chinese.some(section => section.title?.includes(json('src/ui/strings.zh-Hans.json').credits))).toBe(false);
});
