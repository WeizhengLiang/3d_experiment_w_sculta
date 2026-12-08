// Read the production GLBs and the exact poses held by the player.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { runnerImport } from 'vite';
import { collapseTrackSchema } from '../../src/physics/track.ts';

const root = '.';
const files = ['assets/bake/case1.json', 'public/assets/pieces/pump-house.glb', 'public/assets/tracks/case1.json'];
const buffers = await Promise.all(files.map(file => readFile(join(root, file))));
const scene = JSON.parse(buffers[0]);
const track = collapseTrackSchema.parse(JSON.parse(buffers[2]));
const load = async name => (await runnerImport(fileURLToPath(new URL(name, import.meta.url)))).module;
const { contacts, releaseContacts, motion, wheelContacts } = await load('./audit.ts');
const { polytope } = await load('./contact.ts');
const { loadScene, lowestVertex, measure } = await load('./mesh.ts');
const { record } = await load('./record.ts');
const { film } = await load('./film.ts');
const { story } = await load('./story.ts');
const { impactStats, unstruckWakes } = await load('./events.ts');
const { boardTop } = await load('./board.ts');
const meshes = await loadScene(join(root, files[1]));
const releases = await releaseContacts(track, scene);
const [rest] = await contacts(track, scene, [track.frameCount - 1]);
const calm = await record({ ...scene, wind: { ...scene.wind, intensity: 0 } });
const calmDrift = new Map(motion(calm, scene.wind.direction).map(p => [p.id, p.drift]));
const poses = new Map(track.breaks.flatMap(g => g.pieces).map(p => [p.id, p.frames.at(-1)]));
const trace = { strikes: [], impacts: [], peakSpin: { value: 0, frame: 0, subject: '' } };
const replay = await record(scene, trace);
if (JSON.stringify(replay) + '\n' !== buffers[2].toString()) throw new Error('Recording differs from shipped bytes');
const facts = story(track, meshes, await loadScene('public/assets/models/pump-house.glb'));
const scan = await film(track, scene, meshes);
const events = impactStats(track, trace);
const unstruck = unstruckWakes(scan.wakes, trace);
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
console.log('The track contains 1,800 samples at 60 Hz. The first release is frame 820. [Default camera, every ten frames and the final sample](case1-film.webp) · [Fastest shard, consecutive frames](case1-spin.webp) · [Fracture surfaces](break-faces.webp) · [Recorder changes and film review](../../tools/fracture/README.md#recorder-changes-and-the-checks-that-required-them)\n');
console.log(`The collision world includes ${scene.solids.filter(s=>!s.id.startsWith('scene/')).length} intact pump-house solids and ${scene.solids.filter(s=>s.id.startsWith('scene/')).length} surrounding diorama models, including the cistern, salt windrow and figures.\n`);
console.log('On main, the two low main-beam meshes extended about 210 mm below the floor. On the first hull-fitting commit (3b28f8e), the whole-film scan measured 31.793 mm below ground and 43.850 mm between hulls. Checking surrounding models also exposed a 742.946 mm intersection with the cistern in a recording made with only the pump-house colliders.\n');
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
console.log('\n## Whole film\n');
console.log('| Measurement | Maximum | Frame | Piece or pair |\n| --- | ---: | ---: | --- |');
for (const [label, stat, scale] of [
  ['Rendered mesh below ground (mm)', scan.ground, 1000], ['Hull pair penetration (mm)', scan.pair, 1000],
  ['Consecutive ground frames over 5 mm', scan.groundRun, 1], ['Consecutive pair frames over 5 mm', scan.pairRun, 1],
  ['Angular speed touching ground (rad/s)', scan.spin, 1], ['Angular speed between recorded poses (rad/s)', scan.allSpin, 1],
  ['Rapier angular speed at sample time (rad/s)', trace.peakSpin, 1],
  ['Travel on fixed surfaces within 15° (m)', scan.slide, 1],
]) console.log(`| ${label} | ${(stat.value * scale).toFixed(3)} | ${stat.subject ? stat.frame : '—'} | ${stat.subject || '—'} |`);
console.log(`\n${scan.alternations.length} alternating orientation sequences. ${scan.wakes.length} rest-to-motion transitions, ${unstruck.length} without a moving-piece strike. ${scan.unsettled.length} pieces still moving at the end. The recorder emitted ${track.impacts.length} impacts. Minimum closing speed was ${events.minSpeed.toFixed(3)} m/s, maximum per pair in any 60 ticks was ${events.maxRate}, and ${events.restingPairs.length} were between resting bodies.\n`);
const afterWind = track.impacts.filter(i => i.frame >= scene.wind.endFrame);
console.log(`From the wind cutoff at frame ${scene.wind.endFrame}, the recorder emitted ${afterWind.length} impacts. The last impact was at frame ${track.impacts.at(-1)?.frame ?? '—'}.\n`);
console.log('| Wake frame | Receiver | Speed (m/s) | Angular speed (rad/s) | Incoming piece | Intervening piece |\n| ---: | --- | ---: | ---: | --- | --- |');
for (const w of scan.wakes) {
  const witnesses = trace.strikes.filter(s => s.receiver === w.id && s.frame >= w.frame - 1 && s.frame <= w.frame);
  const strike = witnesses.find(s => !s.via) ?? witnesses[0];
  console.log(`| ${w.frame} | ${w.id} | ${w.speed.toFixed(3)} | ${w.angular.toFixed(3)} | ${strike?.striker ?? 'Unconfirmed'} | ${strike?.via ?? '—'} |`);
}
console.log('\n## Board and story measurements\n');
for (const [label,path] of [['Game','content/dioramas/pump-house.json'],['Physics preview','tests/unit/physics/fixtures/pump-house.json']]) {
  const top = boardTop(JSON.parse(await readFile(path,'utf8')));
  console.log(`- ${label} salt top at Y = 0 spans X ±${top.max.x.toFixed(3)} m and Z ±${top.max.z.toFixed(3)} m.`);
}
console.log(`- Final mesh extents are X [${scan.finalBounds.min.x.toFixed(3)}, ${scan.finalBounds.max.x.toFixed(3)}] m and Z [${scan.finalBounds.min.z.toFixed(3)}, ${scan.finalBounds.max.z.toFixed(3)}] m.\n`);
console.log('The 3D distance runs from the plate centre to the nearest mesh edge on the perimeter of either roof sheet. The plan distance measures the projected outer outline on the board. The cover check clips each plate triangle against every roof triangle in plan and compares their heights across the shared footprint. First ground contact is the first sample with a rendered vertex within 2 mm of Y = 0. A dash means the sheet remained supported above the ground.\n');
console.log('| Fact | Main (aae59af) | Rebake |\n| --- | --- | --- |');
const beams = motion(track, scene.wind.direction).filter(p => p.id.startsWith('mainBeam-'));
for (const [label, main, result] of [
  ['Beam downwind drift, pieces 01–03 (m)', '1.423, 1.214, 1.601', beams.map(p=>p.drift.toFixed(3)).join(', ')],
  ['Still-air beam drift (m)', '0.0006, 0.0007, 0.0032', beams.map(p=>calmDrift.get(p.id).toFixed(4)).join(', ')],
  [`Keeper bolt 03 X (post edge ${facts.postEast.toFixed(3)} m)`, '3.378', facts.boltX.toFixed(3)],
  [`Plate 01 Z (post front ${facts.postFront.toFixed(3)} m)`, '1.849', facts.plateZ.toFixed(3)],
  ['First ground frame, plate 01 / roof 01 / roof 02', '861 / 945 / 980', [facts.plateGround, ...facts.roofGround].map(f=>f ?? '—').join(' / ')],
  ['Closest physical roof edge to plate 01 (m)', '1.018', facts.edgeDistance.toFixed(3)],
  ['Projected roof outline to plate 01 (m)', '0.982', facts.planDistance.toFixed(3)],
  ['Plates under a roof', 'None', facts.covered.join(', ') || 'None'],
  ['Named pieces', '38', poses.size],
]) console.log(`| ${label} | ${main} | ${result} |`);
console.log('\n## Bake hashes\n');
for (const [i, file] of files.entries()) console.log(`- \`${createHash('sha256').update(buffers[i]).digest('hex')}\` ${file}`);
