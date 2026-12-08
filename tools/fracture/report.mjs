// Report on the actual shipped poses, then repeat the same bake in still air.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { collapseTrackSchema } from '../../src/physics/track.ts';
import { record } from '../bake/record.ts';
import { motion, releaseContacts } from './audit.ts';

const root = process.argv[2] ?? '.';
const files = ['assets/bake/case1.json', 'public/assets/pieces/pump-house.glb', 'public/assets/tracks/case1.json'];
const buffers = await Promise.all(files.map(file => readFile(join(root, file))));
const scene = JSON.parse(buffers[0]);
const track = collapseTrackSchema.parse(JSON.parse(buffers[2]));
const calm = await record({ ...scene, wind: { ...scene.wind, intensity: 0 } });
const stillAir = new Map(motion(calm, scene.wind.direction).map(p => [p.id, p.drift]));

console.table((await releaseContacts(track)).map(({ frame, pairs, maxDepth, pair }) =>
  ({ frame, pairs, maxOverlapMm: (maxDepth * 1000).toFixed(3), pair })));
console.table(motion(track, scene.wind.direction).map(({ id, drift, excess }) =>
  ({ id, driftM: drift.toFixed(4), stillAirM: stillAir.get(id).toFixed(4), excessSpeedMps: excess.toFixed(4) })));
for (const [i, file] of files.entries()) {
  console.log(createHash('sha256').update(buffers[i]).digest('hex'), file);
}
