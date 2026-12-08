import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Mesh, Quaternion, Vector3, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it, onTestFinished } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
import { caseWeather } from '../../../src/vfx/cases';
import manifest from '../../../public/assets/manifest.json';

const trackPath = 'public/assets/tracks/case1.json';
const readTrack = () => collapseTrackSchema.parse(JSON.parse(readFileSync(trackPath, 'utf8')));

it('drops the rusted fastener first and leaves its fragments and fallen beam on the front apron', () => {
  const track = readTrack();
  const scene = JSON.parse(readFileSync('assets/bake/case1.json', 'utf8'));
  const weather = caseWeather(scene.wind.seed)!;
  expect(scene.wind.direction).toEqual(weather.storm.windDir);
  expect(scene.wind.seed).toBe(weather.id);
  expect(track.frameCount).toBe(Math.round(weather.storm.durationS * track.fps));
  const first = Math.min(...track.breaks.map(g => g.breakFrame));
  expect(track.breaks.filter(g => g.breakFrame === first).map(g => g.objectId).sort())
    .toEqual(['boltPlate', 'keeperBolt']);
  // X/Z footprints in metres. The plate drops at the east post, the shank
  // scatters on the exposed apron, and the timber stretches across its front.
  const landings: Record<string, [number, number, number, number]> = {
    'boltPlate-01': [1.7, 2.5, 1.7, 2.3], 'boltPlate-02': [2.0, 2.7, 1.8, 2.5],
    'keeperBolt-01': [2.2, 3.1, 2.8, 3.2], 'keeperBolt-02': [3.0, 3.8, 2.0, 2.8],
    'keeperBolt-03': [4.2, 5.1, 2.0, 2.8],
    'mainBeam-01': [-0.6, 0.4, 2.0, 2.9], 'mainBeam-02': [0.2, 1.0, 1.1, 1.9],
    'mainBeam-03': [3.6, 4.7, 1.0, 1.8],
  };
  const checked: string[] = [];
  for (const id of ['boltPlate', 'keeperBolt', 'mainBeam']) {
    const group = track.breaks.find(g => g.objectId === id)!;
    expect(group.kind).toBe('snap');
    expect(group.pieces.length).toBeGreaterThan(1);
    if (id === 'mainBeam') expect(group.breakFrame).toBeGreaterThan(first);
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

async function loadScene(path: string) {
  const glb = Uint8Array.from(readFileSync(path));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer, '');
  scene.updateMatrixWorld(true);
  return scene;
}

function measure(root: Object3D) {
  let volume = 0, triangles = 0;
  const materials = new Set<string>(), innerNormals: Vector3[] = [];
  let maxCapOffset = 0;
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
        innerNormals.push(cross.normalize());
        maxCapOffset = Math.max(maxCapOffset, Math.abs(a.x), Math.abs(b.x), Math.abs(c.x));
      }
    }
  });
  return { volume, triangles, materials, innerNormals, maxCapOffset };
}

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
        const [first] = shard.innerNormals;
        if (group.kind === 'cut') {
          expect(shard.maxCapOffset).toBeLessThan(0.00002); // the roof ridge is x = 0
        } else {
          expect(shard.innerNormals.some(n => first.dot(n) < 0.995), piece.id).toBe(true);
        }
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
