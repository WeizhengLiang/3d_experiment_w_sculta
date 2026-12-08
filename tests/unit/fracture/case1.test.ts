import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { cm, colliders } from '../../../tools/fracture/colliders';
import { polytope } from '../../../tools/fracture/contact';
import { Mesh, Quaternion, Triangle, Vector3 } from 'three';
import { loadScene, lowestVertex, measure } from '../../../tools/fracture/mesh';
import { expect, it, onTestFinished } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
import { caseWeather } from '../../../src/vfx/cases';
import { contacts, motion, releaseContacts, wheelContacts } from '../../../tools/fracture/audit';
import scene from '../../../assets/bake/case1.json';
import { story } from '../../../tools/fracture/story';
import manifest from '../../../public/assets/manifest.json';
import diorama from '../../../content/dioramas/pump-house.json';
import { clues } from '../../../content/cases/case1.json';

const trackPath = 'public/assets/tracks/case1.json';
const readTrack = () => collapseTrackSchema.parse(JSON.parse(readFileSync(trackPath, 'utf8')));

it('drops the rusted fastener first and leaves its fragments and fallen beam on the front apron', () => {
  const track = readTrack();
  const weather = caseWeather(scene.wind.seed)!;
  expect(scene.wind.direction).toEqual(weather.storm.windDir);
  expect(scene.wind.seed).toBe(weather.id);
  expect(scene.wind.intensity).toBe(weather.storm.strength);
  expect(track.frameCount).toBe(Math.round(weather.storm.durationS * track.fps));
  const first = Math.min(...track.breaks.map(g => g.breakFrame));
  expect(track.breaks.filter(g => g.breakFrame === first).map(g => g.objectId).sort())
    .toEqual(['boltPlate', 'keeperBolt']);
  const second = Math.min(...track.breaks.map(g => g.breakFrame).filter(f => f > first));
  expect(track.breaks.filter(g => g.breakFrame === second).map(g => g.objectId)).toEqual(['mainBeam']);
  expect(track.breaks.map(g => g.breakFrame)).toEqual([
    820, 820, 844, 843, 844, 844, 846, 846, 846, 850, 852, 852, 852, 854, 856,
  ]);
  expect([scene.wind.startFrame, scene.wind.endFrame]).toEqual([835, 1000]);
  for (const beam of motion(track, scene.wind.direction).filter(p => p.id.startsWith('mainBeam-'))) {
    expect.soft(beam.drift, beam.id).toBeGreaterThanOrEqual(0.25);
    expect.soft(beam.drift, beam.id).toBeLessThanOrEqual(2.5);
  }
});

it('leaves the bolt crumb on the apron in front of the east post and the first plate exposed near a roof edge', async () => {
  const measurements = story(readTrack(), await loadScene('public/assets/pieces/pump-house.glb'),
    await loadScene('public/assets/models/pump-house.glb'));
  // The case text places the crumb on the apron in front of the east post.
  expect.soft(measurements.boltZ).toBeGreaterThan(measurements.postFront + 0.3);
  expect.soft(measurements.boltX).toBeGreaterThan(measurements.postWest - 0.5);
  expect.soft(measurements.boltX).toBeLessThan(measurements.postEast + 0.5);
  expect.soft(measurements.plateZ).toBeGreaterThan(measurements.postFront);
  expect(measurements.plateGround).not.toBeNull();
  expect(measurements.roofGround.some(frame => frame !== null)).toBe(true);
  for (const roof of measurements.roofGround) {
    expect(measurements.plateGround!).toBeLessThan(roof ?? Infinity);
  }
  expect.soft(measurements.covered).toEqual([]);
  // Measured on aae59af from the plate centre to the nearest physical sheet edge in 3D.
  expect.soft(Math.abs(measurements.edgeDistance - 1.018345)).toBeLessThanOrEqual(0.3);
});

it('checks every collider pair at every release tick, including earlier falling pieces', async () => {
  const track = readTrack();
  const pieces = track.breaks.flatMap(g => g.pieces);
  const releases = await releaseContacts(track, scene);
  expect(releases.map(r => r.frame)).toEqual([...new Set(track.breaks.map(g => g.breakFrame))].sort((a, b) => a - b));
  for (const row of releases) expect(row.pairs).toBe(pieces.length * (pieces.length + 1) / 2 + pieces.length * scene.solids.length); // Includes ground.
  expect(releases.filter(r => r.maxDepth > 0.002)).toEqual([]);
});

it('releases from rest within free fall plus 0.5 m/s for each of the first three steps', () => {
  expect(motion(readTrack(), scene.wind.direction).filter(p => p.excess > 0.5)).toEqual([]);
});

it('keeps the beam and clue pieces downwind and brings both roof sheets down during the gust', () => {
  const pushed = scene.breaks.flatMap(g => g.pieces.filter(p => 'pushed' in p && p.pushed === true).map(p => p.id));
  expect(pushed).toEqual([]); // A push would be a false clue in case 1.
  const track = readTrack();
  const pieces = motion(track, scene.wind.direction);
  // Honest contacts may throw other debris upwind; the story needs the beam and the clues downwind.
  const story = new Set([...clues.map(clue => clue.objectId), ...pieces.filter(p => p.id.startsWith('mainBeam-')).map(p => p.id)]);
  expect.soft(pieces.filter(p => story.has(p.id) && p.drift < -0.1)).toEqual([]);
  // Walls may stand: a roofless pump house is a fair wreck. The roof must come down in the gust.
  for (const g of track.breaks.filter(g => g.objectId.startsWith('wall') || g.objectId === 'roof')) {
    expect.soft(scene.wind.startFrame).toBeLessThanOrEqual(g.breakFrame);
    for (const piece of g.objectId === 'roof' ? g.pieces : []) {
      const falling = piece.frames.findIndex(pose => pose[1] < piece.frames[0][1] - 0.1);
      expect.soft(falling, piece.id).toBeGreaterThan(0);
      expect.soft(scene.wind.endFrame, piece.id).toBeGreaterThan(g.breakFrame + falling);
    }
  }
});

it('attributes the beam landing to the wind by repeating the recording in still air', () => {
  const dir = mkdtempSync(join(tmpdir(), 'case1-calm-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, 'scene.json'), output = join(dir, 'track.json');
  // Without wind the beams stay on their posts. Three seconds after the beam release show that,
  // and keep this re-recording well inside the CI time limit (a full 30 s film took over 600 s there).
  const beam = scene.breaks.find(g => g.objectId === 'mainBeam')!;
  writeFileSync(input, JSON.stringify({ ...scene, frameCount: beam.breakFrame + 180, wind: { ...scene.wind, intensity: 0 } }));
  execFileSync(process.execPath, ['tools/fracture/record.mjs', input, output]);
  const calm = collapseTrackSchema.parse(JSON.parse(readFileSync(output, 'utf8')));
  const beams = motion(calm, scene.wind.direction).filter(p => p.id.startsWith('mainBeam-'));
  expect(beams).toHaveLength(3);
  const storm = motion(readTrack(), scene.wind.direction);
  for (const p of beams) expect(storm.find(b => b.id === p.id)!.drift).toBeGreaterThan(p.drift);
  for (const p of beams) expect.soft(Math.abs(p.drift), p.id).toBeLessThanOrEqual(0.3);
}, 600_000);

it('gives every snapped piece an actual inner surface', async () => {
  const root = await loadScene('public/assets/pieces/pump-house.glb');
  for (const group of readTrack().breaks.filter(g => g.kind === 'snap')) {
    for (const piece of group.pieces) {
      expect.soft(measure(root.getObjectByName(piece.id)!).inner.length, piece.id).toBeGreaterThan(0);
    }
  }
});

// GLB normal seams duplicate positions. Reconnect the triangles by their
// geometric edges, so two patches separated by a window are tested separately.
function connectedPatches(triangles: Triangle[]) {
  const edges = new Map<string, number[]>();
  const neighbours = triangles.map(() => new Set<number>());
  for (const [i, t] of triangles.entries()) {
    const keys = [t.a, t.b, t.c].map(v => v.toArray().map(x => Math.round(x * 1e6)).join(','));
    for (let j = 0; j < 3; j++) {
      const edge = [keys[j], keys[(j + 1) % 3]].sort().join('/');
      const incident = edges.get(edge) ?? [];
      for (const k of incident) { neighbours[i].add(k); neighbours[k].add(i); }
      incident.push(i);
      edges.set(edge, incident);
    }
  }
  const visited = new Set<number>(), patches: Triangle[][] = [];
  for (const i of triangles.keys()) {
    if (visited.has(i)) continue;
    const patch: Triangle[] = [], pending = [i];
    while (pending.length) {
      const j = pending.pop()!;
      if (visited.has(j)) continue;
      visited.add(j);
      patch.push(triangles[j]);
      pending.push(...neighbours[j]);
    }
    patches.push(patch);
  }
  return patches;
}

it('measures facet count and angular spread separately on each mating surface, and planarity on every cut', async () => {
  const root = await loadScene('public/assets/pieces/pump-house.glb');
  const { breaks } = readTrack();
  expect(breaks.filter(g => g.kind === 'cut').map(g => g.objectId)).toEqual(['roof']);
  for (const group of breaks) {
    const shards = group.pieces.map(p => ({ id: p.id, ...measure(root.getObjectByName(p.id)!) }));
    for (const shard of shards) {
      if (group.kind === 'cut') {
        expect(shard.inner.length, shard.id).toBeGreaterThan(0);
        for (const t of shard.inner) {
          expect(Math.abs(t.getNormal(new Vector3()).x), shard.id).toBeGreaterThan(0.99999);
          // The Sculta cut is the world-space ridge plane, x = 0.
          expect(Math.max(Math.abs(t.a.x), Math.abs(t.b.x), Math.abs(t.c.x)), shard.id).toBeLessThan(0.00002);
        }
        continue;
      }
      const surfaces = new Map<string, Triangle[]>();
      for (const triangle of shard.inner) {
        // Identify the shard on the other side at assembly. Opposite caps can
        // have different triangulations where the boolean clips a bevel.
        const center = triangle.getMidpoint(new Vector3());
        let neighbour = '', nearest = Infinity;
        for (const other of shards) {
          if (other === shard) continue;
          for (const face of other.inner) {
            const distance = face.closestPointToPoint(center, new Vector3()).distanceToSquared(center);
            if (distance < nearest) { nearest = distance; neighbour = other.id; }
          }
        }
        expect(Math.sqrt(nearest), shard.id).toBeLessThan(0.00015);
        const triangles = surfaces.get(neighbour) ?? [];
        triangles.push(triangle);
        surfaces.set(neighbour, triangles);
      }
      for (const [neighbour, triangles] of surfaces) {
        for (const patch of connectedPatches(triangles)) {
          const label = shard.id + ' against ' + neighbour;
          const normals: Vector3[] = [];
          for (const face of patch) {
            const normal = face.getNormal(new Vector3());
            // Coplanar triangles produced by clipping count as one facet.
            if (!normals.some(n => n.angleTo(normal) < Math.PI / 180)) normals.push(normal);
          }
          expect.soft(normals.length, label).toBeGreaterThanOrEqual(12);
          const spread = Math.max(...normals.flatMap(n => normals.map(m => n.angleTo(m))));
          expect.soft(spread * 180 / Math.PI, label).toBeGreaterThanOrEqual(35);
        }
      }
    }
  }
});

it('reassembles the source GLB from closed volumes with distinct snapped and cut faces', async () => {
  const track = readTrack();
  const [intact, fractured] = await Promise.all([
    loadScene('public/assets/models/pump-house.glb'), loadScene('public/assets/pieces/pump-house.glb'),
  ]);
  let triangles = manifest.totals.triangles;
  const ids: string[] = [];
  for (const group of track.breaks) {
    let volume = 0;
    for (const piece of group.pieces) {
      ids.push(piece.id);
      const node = fractured.getObjectByName(piece.id)!;
      expect(node, piece.id).toBeDefined();
      const pose = piece.frames[0];
      expect(node.getWorldPosition(new Vector3()).distanceTo(new Vector3().fromArray(pose))).toBeLessThan(0.0001);
      const orientation = new Quaternion().fromArray(pose, 3).normalize();
      expect(node.getWorldQuaternion(new Quaternion()).angleTo(orientation)).toBeLessThan(0.0001);
      const shard = measure(node);
      volume += shard.volume;
      triangles += shard.triangles;
      expect(shard.volume, piece.id).toBeGreaterThan(0);
      if (group.pieces.length > 1) {
        expect(piece.innerFaces.length).toBeGreaterThan(0);
        expect(shard.materials).toContain(group.material + '.inner');
      }
      if (group.objectId === 'keeperBolt') expect(shard.materials).toContain('flaked rust');
      // The player holds the last sample indefinitely.
      expect(piece.frames.at(-1), piece.id).toEqual(piece.frames.at(-13));
    }
    const original = measure(intact.getObjectByName(group.objectId)!);
    const joints = scene.breaks.find(g => g.objectId === group.objectId)!.jointVolume;
    expect((volume + joints) / original.volume, group.objectId).toBeCloseTo(1, 4);
  }
  expect(fractured.children.map(node => node.name).sort()).toEqual(ids.sort());
  expect(ids.length).toBeLessThanOrEqual(400);
  expect(triangles).toBeLessThanOrEqual(150_000);
});

// CI's Node-only suite checks the shipped geometry and recording above.
// This also exercises Blender's booleans, Sculta and the glTF exporter.
it.runIf(process.env.CASE1_REBAKE === '1')('rebuilds all three shipped files byte for byte twice', () => {
  const dir = mkdtempSync(join(tmpdir(), 'case1-rebake-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  for (const pass of ['first', 'second']) {
    const output = join(dir, pass);
    execFileSync('blender', ['-b', '-t', '1', '--python-exit-code', '1', '-P', 'tools/fracture/fracture.py', '--', output]);
    const input = join(output, 'case1.json'), track = join(output, 'track.json');
    execFileSync(process.execPath, ['tools/fracture/record.mjs', input, track]);
    for (const [fresh, shipped] of [
      [input, 'assets/bake/case1.json'], [join(output, 'pump-house.glb'), 'public/assets/pieces/pump-house.glb'],
      [track, trackPath],
    ]) {
      expect(readFileSync(fresh).equals(readFileSync(shipped)), pass + ' bake of ' + shipped).toBe(true);
    }
  }
}, 240_000);

it('retains all 38 named shards', () => {
  const counts = {
    boltPlate: 2, keeperBolt: 3, lowerPin: 2, mainBeam: 3, postEast: 2, postWest: 2,
    braceEast: 2, braceWest: 2, kingPost: 2, wallWest: 4, wallEast: 4, windowStile: 2,
    windowSill: 2, wallBack: 4, roof: 2,
  };
  const ids = Object.entries(counts).flatMap(([name, count]) =>
    Array.from({ length: count }, (_, i) => name + '-0' + (i + 1)));
  expect(readTrack().breaks.flatMap(group => group.pieces.map(p => p.id)).sort()).toEqual(ids.sort());
});

it('fits each recorded collider to the volume of its rendered shard', async () => {
  const pieces = await loadScene('public/assets/pieces/pump-house.glb');
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    for (const piece of scene.breaks.flatMap(group => group.pieces)) {
      expect(piece.hulls.length, piece.id).toBeGreaterThan(0);
      const volume = piece.hulls.reduce((sum, h) => sum + polytope(world, h).volume, 0);
      const ratio = volume / measure(pieces.getObjectByName(piece.id)!).volume;
      expect.soft(ratio, piece.id).toBeGreaterThanOrEqual(0.90);
      expect.soft(ratio, piece.id).toBeLessThanOrEqual(1.01);
    }
  } finally { world.free(); }
});

it('keeps every rendered vertex within 5 mm of or above the ground at rest', async () => {
  const pieces = await loadScene('public/assets/pieces/pump-house.glb');
  for (const piece of readTrack().breaks.flatMap(group => group.pieces)) {
    const root = pieces.getObjectByName(piece.id)!;
    const pose = piece.frames.at(-1)!;
    root.position.fromArray(pose);
    root.quaternion.fromArray(pose, 3);
    root.updateMatrixWorld(true);
    const lowest = lowestVertex(root);
    expect.soft(lowest, piece.id).toBeGreaterThanOrEqual(-0.005);
  }
});

it('includes every unbroken pump-house solid and surrounding model in the bake', async () => {
  const intact = await loadScene('public/assets/models/pump-house.glb');
  for (const group of scene.breaks) intact.getObjectByName(group.objectId)!.removeFromParent();
  const expected: string[] = [];
  intact.traverse(node => { if (node instanceof Mesh) expected.push(node.name); });
  const scenery = diorama.models.filter(m => !('breakable' in m) && !m.url.startsWith('data:'));
  expected.push(...scenery.map(m => 'scene/' + m.id));
  expect(scene.solids.map(s => s.id).sort()).toEqual(expected.sort());
});

it('keeps settled pieces within 5 mm of every other mesh and fixed solid', async () => {
  const track = readTrack();
  const [rest] = await contacts(track, scene, [track.frameCount - 1]);
  // The build certifies the rendered solid inside the hulls padded by 0.5 mm
  // per axis. Include the worst-case padding of both meshes in the depth bound.
  const margin = 2 * Math.sqrt(3) * 0.0005;
  expect(rest.rows.filter(row => Math.max(row.piece, row.solid) + margin > 0.005)).toEqual([]);
});

it('keeps both roof sheets clear of the wheel throughout the collapse', async () => {
  const rows = await wheelContacts(readTrack(), scene);
  expect(rows.map(p => p.id)).toEqual(['roof-01', 'roof-02']);
  for (const p of rows) expect(p.maxDepth, p.id).toBeLessThanOrEqual(0.005);
});

it('stops a falling roof sheet on the pump wheel', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -9.81 * cm, z: 0 });
  try {
    world.lengthUnit = cm;
    const rim = scene.solids.find(s => s.id === 'rim')!;
    for (const desc of colliders(rim)) world.createCollider(desc);
    // Drop the real sheet flat through the top of the rim. Constrain rotation
    // to distinguish passing through the rim from tipping off its edge.
    const panel = scene.breaks.find(g => g.objectId === 'roof')!.pieces[0];
    const body = world.createRigidBody(rapier.RigidBodyDesc.dynamic()
      .setTranslation(0.56 * cm, 2.5 * cm, 1.71 * cm).lockRotations().setCcdEnabled(true));
    for (const desc of colliders(panel)) world.createCollider(desc, body);
    for (let frame = 0; frame < 120; frame++) world.step();
    // The top of the rendered wheel is 1.725 m above the ground.
    expect(body.translation().y / cm).toBeGreaterThan(1.70);
    expect(body.translation().y / cm).toBeLessThan(1.85);
  } finally { world.free(); }
});
