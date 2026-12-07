import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const sources = join(root, 'assets/sculta');
const target = join(root, 'public/assets/models');
const manifest = join(root, 'public/assets/manifest.json');
// Resolve both CLIs from the local, lockfile-pinned packages.
const sculta = fileURLToPath(new URL('../bin/sculta.mjs', import.meta.resolve('sculta-3d')));
const transform = fileURLToPath(new URL('../bin/cli.js', import.meta.resolve('@gltf-transform/cli')));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');

function trianglesInScene(glb) {
  const json = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  // Count each placement of a shared mesh. Sculta emits triangles only.
  let count = 0;
  for (const node of json.nodes) {
    if (node.mesh === undefined) continue;
    for (const primitive of json.meshes[node.mesh].primitives) {
      if ((primitive.mode ?? 4) !== 4) throw new Error('Expected a triangle primitive');
      count += json.accessors[primitive.indices ?? primitive.attributes.POSITION].count / 3;
    }
  }
  return count;
}

const files = (await readdir(sources, { withFileTypes: true }))
  .filter(file => file.isFile() && file.name.endsWith('.sculta')).map(file => file.name).sort();
await mkdir(target, { recursive: true });
let previous = [];
try {
  previous = JSON.parse(await readFile(manifest, 'utf8')).models;
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const staging = await mkdtemp(join(target, '.build-'));
try {
  const finished = join(staging, 'models');
  await mkdir(finished);
  const models = [];
  const totals = { triangles: 0, bytes: 0 };
  for (const file of files) {
    const name = file.slice(0, -'.sculta'.length);
    const source = await readFile(join(sources, file));
    const raw = join(staging, 'raw.tmp.glb');
    const unique = join(staging, 'dedup.tmp.glb');
    const welded = join(staging, 'weld.tmp.glb');
    const output = join(finished, name + '.glb');
    console.log(`Building ${file}`);
    execFileSync(process.execPath, [sculta, 'eval', '--strict', '--scene', '--out', raw, '-'], { input: source });
    for (const args of [['dedup', raw, unique], ['weld', unique, welded], ['meshopt', welded, output]]) {
      execFileSync(process.execPath, [transform, ...args]);
    }
    const glb = await readFile(output);
    const triangles = trianglesInScene(glb);
    models.push({ name, sourceSha256: sha256(source), glbSha256: sha256(glb), triangles, bytes: glb.length });
    totals.triangles += triangles;
    totals.bytes += glb.length;
  }
  await writeFile(join(staging, 'manifest.json'), JSON.stringify({ models, totals }, null, 2) + '\n');
  // Publish only after all source files have compiled and compressed successfully.
  for (const { name } of models) await rename(join(finished, name + '.glb'), join(target, name + '.glb'));
  // Retire only files owned by the previous manifest when a source is renamed or removed.
  const names = new Set(models.map(model => model.name));
  for (const { name } of previous) {
    if (name === basename(name) && !names.has(name)) await rm(join(target, name + '.glb'), { force: true });
  }
  await rename(join(staging, 'manifest.json'), manifest);
  console.log(`${models.length} models, ${totals.triangles} triangles, ${totals.bytes} bytes`);
} finally {
  await rm(staging, { recursive: true, force: true });
}
