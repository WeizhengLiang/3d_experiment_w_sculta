import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Mesh, Quaternion, Triangle, Vector3, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it, onTestFinished } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
import { caseWeather } from '../../../src/vfx/cases';
import { motion, releaseContacts } from '../../../tools/fracture/audit';
import scene from '../../../assets/bake/case1.json';
import manifest from '../../../public/assets/manifest.json';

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
  // X/Z footprints in metres. The exposed apron wraps the front and east post.
  const landings: Record<string, [number, number, number, number]> = {
    'boltPlate-01': [2.2, 2.8, 1.7, 2.3], 'boltPlate-02': [2.3, 2.9, 1.0, 1.5],
    'keeperBolt-01': [2.6, 3.3, 1.9, 2.5], 'keeperBolt-02': [3.0, 3.8, 2.0, 2.8],
    'keeperBolt-03': [3.0, 3.8, 2.1, 2.8],
    'mainBeam-01': [-0.6, 0.4, 1.7, 2.4], 'mainBeam-02': [0.9, 1.6, 1.3, 1.9],
    'mainBeam-03': [2.8, 3.6, 1.7, 2.4],
  };
  const checked: string[] = [];
  for (const id of ['boltPlate', 'keeperBolt', 'mainBeam']) {
    const group = track.breaks.find(g => g.objectId === id)!;
    expect(group.kind).toBe('snap');
    expect(group.pieces.length).toBeGreaterThan(1);
    for (const piece of group.pieces) {
      const start = new Vector3().fromArray(piece.frames[0]);
      const end = new Vector3().fromArray(piece.frames.at(-1)!);
      expect(end.y, piece.id).toBeGreaterThanOrEqual(0);
      expect(end.y, piece.id).toBeLessThan(0.85);
      const [west, east, back, front] = landings[piece.id];
      expect(end.x, piece.id).toBeGreaterThan(west);
      expect(end.x, piece.id).toBeLessThan(east);
      expect(end.z, piece.id).toBeGreaterThan(back);
      expect(end.z, piece.id).toBeLessThan(front);
      checked.push(piece.id);
      if (id === 'mainBeam') {
        const downwind = new Vector3().fromArray(weather.storm.windDir).normalize();
        expect(end.clone().sub(start).dot(downwind), piece.id).toBeGreaterThan(0.25);
      }
    }
  }
  expect(checked.sort()).toEqual(Object.keys(landings).sort());
});

it('checks every collider pair at every release tick, including earlier falling pieces', async () => {
  const track = readTrack();
  const pieces = track.breaks.flatMap(g => g.pieces);
  const releases = await releaseContacts(track);
  expect(releases.map(r => r.frame)).toEqual([...new Set(track.breaks.map(g => g.breakFrame))].sort((a, b) => a - b));
  for (const row of releases) expect(row.pairs).toBe(pieces.length * (pieces.length + 1) / 2); // Includes ground.
  expect(releases.filter(r => r.maxDepth > 0.002)).toEqual([]);
});

it('releases from rest within free fall plus 0.5 m/s for each of the first three steps', () => {
  expect(motion(readTrack(), scene.wind.direction).filter(p => p.excess > 0.5)).toEqual([]);
});

it('keeps unpushed pieces downwind and exposes the falling walls and roof to the gust', () => {
  const pushed = scene.breaks.flatMap(g => g.pieces.filter(p => 'pushed' in p && p.pushed === true).map(p => p.id));
  expect(pushed).toEqual([]); // A push would be a false clue in case 1.
  const track = readTrack();
  const pieces = motion(track, scene.wind.direction);
  expect.soft(pieces.filter(p => !pushed.includes(p.id) && p.drift < -0.1)).toEqual([]);
  for (const g of track.breaks.filter(g => g.objectId.startsWith('wall') || g.objectId === 'roof')) {
    expect.soft(scene.wind.startFrame).toBeLessThanOrEqual(g.breakFrame);
    for (const piece of g.pieces) {
      const falling = piece.frames.findIndex(pose => pose[1] < piece.frames[0][1] - 0.1);
      expect(falling, piece.id).toBeGreaterThan(0);
      expect.soft(scene.wind.endFrame, piece.id).toBeGreaterThan(g.breakFrame + falling);
    }
  }
});

it('attributes the beam landing to the wind by repeating the recording in still air', () => {
  const dir = mkdtempSync(join(tmpdir(), 'case1-calm-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const input = join(dir, 'scene.json'), output = join(dir, 'track.json');
  writeFileSync(input, JSON.stringify({ ...scene, wind: { ...scene.wind, intensity: 0 } }));
  execFileSync(process.execPath, ['tools/bake/record.ts', input, output]);
  const calm = collapseTrackSchema.parse(JSON.parse(readFileSync(output, 'utf8')));
  const beams = motion(calm, scene.wind.direction).filter(p => p.id.startsWith('mainBeam-'));
  expect(beams).toHaveLength(3);
  for (const p of beams) expect.soft(Math.abs(p.drift), p.id).toBeLessThanOrEqual(0.3);
});

async function loadScene(path: string) {
  const glb = Uint8Array.from(readFileSync(path));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer, '');
  scene.updateMatrixWorld(true);
  return scene;
}

function measure(root: Object3D) {
  let volume = 0, triangles = 0;
  const materials = new Set<string>();
  const inner: Triangle[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    // GLTFLoader builds a separate mesh for each glTF material primitive.
    const material = node.material.name;
    materials.add(material);
    const { index, attributes } = node.geometry;
    const vertex = (i: number) => new Vector3()
      .fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    const count = index?.count ?? attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      volume += a.dot(cross) / 6;
      triangles++;
      if (material.endsWith('.inner') && cross.lengthSq() > 1e-18) {
        inner.push(new Triangle(a, b, c));
      }
    }
  });
  return { volume, triangles, materials, inner };
}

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
    expect(volume / original.volume, group.objectId).toBeCloseTo(1, 4);
  }
  expect(fractured.children.map(node => node.name).sort()).toEqual(ids.sort());
  expect(ids.length).toBeLessThanOrEqual(400);
  expect(triangles).toBeLessThanOrEqual(150_000);
});

it('reproduces the shipped recording with the physics recorder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'case1-bake-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'case1.json');
  execFileSync(process.execPath, ['tools/bake/record.ts', 'assets/bake/case1.json', path]);
  expect(readFileSync(path).equals(readFileSync(trackPath))).toBe(true);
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
    execFileSync(process.execPath, ['tools/bake/record.ts', input, track]);
    for (const [fresh, shipped] of [
      [input, 'assets/bake/case1.json'], [join(output, 'pump-house.glb'), 'public/assets/pieces/pump-house.glb'],
      [track, trackPath],
    ]) {
      expect(readFileSync(fresh).equals(readFileSync(shipped)), pass + ' bake of ' + shipped).toBe(true);
    }
  }
}, 120_000);
