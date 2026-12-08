// Read the production GLBs and the exact poses held by the player.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { runnerImport } from 'vite';
import { collapseTrackSchema } from '../../src/physics/track.ts';

const root = process.argv[2] ?? '.';
const files = ['assets/bake/case1.json', 'public/assets/pieces/pump-house.glb', 'public/assets/tracks/case1.json'];
const buffers = await Promise.all(files.map(file => readFile(join(root, file))));
const scene = JSON.parse(buffers[0]);
const track = collapseTrackSchema.parse(JSON.parse(buffers[2]));
const load = async name => (await runnerImport(fileURLToPath(new URL(name, import.meta.url)))).module;
const { contacts, releaseContacts, motion, wheelContacts } = await load('./audit.ts');
const { polytope } = await load('./contact.ts');
const { loadScene, lowestVertex, measure } = await load('./mesh.ts');
const { record } = await load('./record.ts');
const meshes = await loadScene(join(root, files[1]));
const releases = await releaseContacts(track, scene);
const [rest] = await contacts(track, scene, [track.frameCount - 1]);
const calm = await record({ ...scene, wind: { ...scene.wind, intensity: 0 } });
const calmDrift = new Map(motion(calm, scene.wind.direction).map(p => [p.id, p.drift]));
const poses = new Map(track.breaks.flatMap(g => g.pieces).map(p => [p.id, p.frames.at(-1)]));
const { landings } = await load('../../tests/unit/fracture/landings.ts');
const clues = Object.entries(landings).map(([id, [west, east, back, front]]) => {
  const [x, y, z] = poses.get(id);
  return { id, x, y, z, west, east, back, front,
    inside: x > west && x < east && z > back && z < front && y >= 0 && y < 0.85 };
});
const mm = metres => (metres * 1000).toFixed(3);
const rows = [];
await rapier.init();
const world = new rapier.World({ x: 0, y: 0, z: 0 });
try {
  for (const piece of scene.breaks.flatMap(g => g.pieces)) {
    const node = meshes.getObjectByName(piece.id), pose = poses.get(piece.id);
    const mesh = measure(node).volume;
    const volume = piece.hulls.reduce((v, h) => v + polytope(world, h).volume, 0);
    node.position.fromArray(pose);
    node.quaternion.fromArray(pose, 3);
    node.updateMatrixWorld(true);
    rows.push({ id: piece.id, hulls: piece.hulls.length, mesh, volume, floor: Math.max(0, -lowestVertex(node)) });
  }
} finally { world.free(); }

console.log('# Case 1 fracture measurements\n');
console.log('The final 60 Hz sample uses the authored shard meshes. The ground plane is at Y = 0. [Assembled and settled pump house](pump-house.webp) · [Individual members](members.webp)\n');
console.log(`**${clues.filter(c => c.inside).length} of ${clues.length} clue pieces rest inside their required footprints.** [Measured endpoints and limits](#clue-footprints)\n`);
console.log('## Volume\n');
console.log('Mesh volume is the signed tetrahedron sum over the triangles in the shipped GLB. Collider volume sums the cooked Rapier convex hulls on each rigid body. The BSP partition gives those hulls disjoint cells. Volumes are cubic metres.\n');
console.log('| Piece | Hulls | Mesh (m³) | Collider (m³) | Collider / mesh |\n| --- | ---: | ---: | ---: | ---: |');
for (const p of rows) console.log(`| ${p.id} | ${p.hulls} | ${p.mesh.toFixed(8)} | ${p.volume.toFixed(8)} | ${(100 * p.volume / p.mesh).toFixed(2)}% |`);
console.log('\n## Release contacts\n');
console.log('| Frame | Body pairs including ground and fixed solids | Deepest pair | Depth (mm) |\n| ---: | ---: | --- | ---: |');
for (const p of releases) console.log(`| ${p.frame} | ${p.pairs} | ${p.pair || '—'} | ${mm(p.maxDepth)} |`);
console.log('\n## Rest penetration\n');
console.log('Ground depth uses every rendered vertex. Piece and fixed-solid depths use the separating-axis test on each pair of convex parts. The build certifies that every rendered solid lies inside its hulls padded by 0.5 mm along each axis. Adding 1.733 mm to a pair depth bounds the two mesh surfaces. Zero in the table means the cooked hulls touch or are separated.\n');
console.log('| Piece | Ground (mm) | Other piece (mm) | Neighbour | Fixed solid (mm) | Solid |\n| --- | ---: | ---: | --- | ---: | --- |');
for (const [i, p] of rest.rows.entries()) console.log(`| ${p.id} | ${mm(rows[i].floor)} | ${mm(p.piece)} | ${p.neighbour || '—'} | ${mm(p.solid)} | ${p.obstacle || '—'} |`);
console.log('\n## Roof and wheel\n');
for (const p of await wheelContacts(track, scene)) console.log(`- ${p.id} reached ${mm(p.maxDepth)} mm of wheel penetration over its recorded samples.\n`);
console.log('## Wind and release speed\n');
console.log('| Piece | Storm drift (m) | Still-air drift (m) | Release speed excess (m/s) |\n| --- | ---: | ---: | ---: |');
for (const p of motion(track, scene.wind.direction)) console.log(`| ${p.id} | ${p.drift.toFixed(4)} | ${calmDrift.get(p.id).toFixed(4)} | ${p.excess.toFixed(4)} |`);
console.log('\n## Clue footprints\n');
console.log('The test also requires each piece centre to rest at a height of at least 0 m and below 0.85 m.\n');
console.log('| Piece | Final X (m) | Required X (m) | Final Z (m) | Required Z (m) | Height (m) | In footprint |\n| --- | ---: | --- | ---: | --- | ---: | --- |');
for (const { id, x, y, z, west, east, back, front, inside } of clues) {
  console.log(`| ${id} | ${x.toFixed(3)} | ${west} to ${east} | ${z.toFixed(3)} | ${back} to ${front} | ${y.toFixed(3)} | ${inside ? 'Yes' : 'No'} |`);
}
console.log('\n## Bake hashes\n');
for (const [i, file] of files.entries()) console.log(`- \`${createHash('sha256').update(buffers[i]).digest('hex')}\` ${file}`);
