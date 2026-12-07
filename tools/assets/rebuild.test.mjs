import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFile, mkdir, mkdtemp, readFile, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

test('rebuilds are reproducible and a failed or renamed source leaves consistent outputs', async t => {
  const root = await mkdtemp(join(tmpdir(), 'salt-assets-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const sources = join(root, 'assets/sculta');
  const output = join(root, 'public/assets');
  const build = join(root, 'tools/assets/build.mjs');
  await mkdir(sources, { recursive: true });
  await mkdir(dirname(build), { recursive: true });
  await copyFile(new URL('build.mjs', import.meta.url), build);
  const scultaEntry = fileURLToPath(import.meta.resolve('sculta-3d'));
  await symlink(join(dirname(scultaEntry), '../..'), join(root, 'node_modules'), 'junction');
  const run = () => execFileSync(process.execPath, [build], { stdio: 'pipe' });
  const manifest = () => readFile(join(output, 'manifest.json'), 'utf8');
  const box = 'block = box(1,2,3) | align_z0(0)\n';
  await writeFile(join(sources, 'plank.sculta'), box);
  run();
  const first = await manifest();
  const before = await readFile(join(output, 'models/plank.glb'));
  run();
  assert.equal(await manifest(), first);
  assert.deepEqual(await readFile(join(output, 'models/plank.glb')), before);

  await writeFile(join(sources, 'plank.sculta'), box.replace('1,2,3', '2,2,3'));
  await writeFile(join(sources, 'vat.sculta'), 'invalid(');
  assert.throws(run);
  assert.equal(await manifest(), first);
  assert.deepEqual(await readFile(join(output, 'models/plank.glb')), before);

  await unlink(join(sources, 'plank.sculta'));
  await writeFile(join(sources, 'vat.sculta'), box);
  await writeFile(join(output, 'models/handmade.glb'), 'independent asset');
  run();
  assert.deepEqual(JSON.parse(await manifest()).models.map(m => m.name), ['vat']);
  await assert.rejects(readFile(join(output, 'models/plank.glb')), { code: 'ENOENT' });
  assert.equal(await readFile(join(output, 'models/handmade.glb'), 'utf8'), 'independent asset');
});
