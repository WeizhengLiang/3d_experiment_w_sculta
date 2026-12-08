import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Quaternion, Raycaster, Vector3 } from 'three';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { expect, it, onTestFinished } from 'vitest';
import { contacts, motion } from '../../../tools/fracture/audit';
import { loadScene, lowestVertex, measure } from '../../../tools/fracture/mesh';
import { polytope } from '../../../tools/fracture/contact';
import { sceneSchema } from '../../../tools/fracture/scene';
import manifest from '../../../public/assets/manifest.json';
import { Storm } from '../../../src/vfx/storm';
import { StormWind } from '../../../src/world/wind';
import { collapseTrackSchema } from '../../../src/physics/track';

function track(caseId: number) {
  return collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/case' + caseId + '.json', 'utf8')));
}

it('settles the empty cart bed and fallen stall canopy before the storm peak, then deposits sand on both', () => {
  const film = track(2);
  const scene = sceneSchema.parse(JSON.parse(readFileSync('assets/bake/case2.json', 'utf8')));
  let frame = 0, peak = -1, settle = -1;
  const storm = new Storm(new StormWind(), ({ phase }) => {
    if (phase === 'peak') peak = frame;
    if (phase === 'settle') settle = frame;
  });
  storm.start({ id: scene.wind.seed, storm: {
    durationS: film.frameCount / film.fps, windDir: scene.wind.direction, strength: scene.wind.intensity,
  } });
  for (frame = 1; frame <= film.frameCount; frame++) storm.step(1 / film.fps);
  expect(peak).toBeGreaterThan(0);
  expect(settle).toBeGreaterThan(peak);
  for (const [id, west, east] of [['cart-bed', -4.5, -1], ['stall-canopy', 0.5, 5.5]] as const) {
    const group = film.breaks.find(g => g.pieces.some(p => p.id === id))!;
    const piece = group.pieces.find(p => p.id === id)!;
    const end = piece.frames.at(-1)!;
    expect(group.breakFrame).toBeLessThan(peak);
    expect(end[0]).toBeGreaterThan(west);
    expect(end[0]).toBeLessThan(east);
    expect(Math.abs(end[2])).toBeLessThan(2.5);
    expect(end[1]).toBeLessThan(piece.frames[0][1] - 0.35);
    const beforePeak = piece.frames[peak - group.breakFrame - 1];
    expect(beforePeak[1]).toBeLessThan(piece.frames[0][1] - 0.35);
    for (const pose of piece.frames.slice(peak - group.breakFrame - film.fps, peak - group.breakFrame)) {
      expect(new Vector3().fromArray(beforePeak).distanceTo(new Vector3().fromArray(pose))).toBeLessThan(0.002);
      expect(new Quaternion().fromArray(beforePeak, 3).normalize()
        .angleTo(new Quaternion().fromArray(pose, 3).normalize())).toBeLessThan(0.005);
    }
    // The later deposit can press a resting piece a fraction deeper into its support.
    expect(new Vector3().fromArray(beforePeak).distanceTo(new Vector3().fromArray(end))).toBeLessThan(0.002);
  }
  expect(film.breaks.find(g => g.objectId === 'storm-sand')!.breakFrame).toBe(settle);
});

it('cuts the southwest guy at the stake before the three snaps and the fall of the lantern', () => {
  const film = track(3);
  const cut = film.breaks.filter(g => g.kind === 'cut');
  expect(cut.map(g => g.objectId)).toEqual(['guySW']);
  const tail = cut[0].pieces.find(p => p.id === 'guySW-tail')!;
  const end = tail.frames.at(-1)!;
  expect(Math.hypot(end[0] + 2.56, end[2] - 2.56)).toBeLessThan(1.1);
  expect(end[1]).toBeLessThan(0.55);
  for (const id of ['guySE', 'guyNW', 'guyNE', 'tower-frame']) {
    const group = film.breaks.find(g => g.objectId === id)!;
    expect(group.kind).toBe('snap');
    expect(group.breakFrame).toBeGreaterThan(cut[0].breakFrame);
    if (id === 'tower-frame') continue;
    // A comparison tail stays beside each of the other three named stakes.
    const stakeX = id.endsWith('W') ? -2.56 : 2.56;
    const stakeZ = id.includes('N') ? -2.56 : 2.56;
    const [x, y, z] = group.pieces.find(p => p.id === id + '-tail')!.frames.at(-1)!;
    expect(Math.hypot(x - stakeX, z - stakeZ), id).toBeLessThan(1.1);
    expect(y, id).toBeLessThan(0.55);
  }
  const lamp = film.breaks.flatMap(g => g.pieces).find(p => p.id === 'tower-lantern')!;
  expect(lamp.frames.at(-1)![1]).toBeLessThan(1.4);
});

it('keeps the long cut end in the southwest approach and the lantern downwind of the footings', () => {
  const shards = track(3).breaks.flatMap(g => g.pieces);
  const end = (id: string) => shards.find(p => p.id === id)!.frames.at(-1)!;
  const long = end('guySW-length'), tail = end('guySW-tail'), lamp = end('tower-lantern');
  expect(long[0]).toBeGreaterThan(-2.6);
  expect(long[0]).toBeLessThan(1.2);
  expect(long[2]).toBeGreaterThan(0.6);
  expect(long[2]).toBeLessThan(3.5);
  expect(long[1]).toBeLessThan(0.45);
  expect(Math.hypot(long[0] - tail[0], long[2] - tail[2])).toBeGreaterThan(1);
  expect(lamp[0]).toBeGreaterThan(1.2);
  expect(lamp[0]).toBeLessThan(7);
  expect(Math.abs(lamp[2])).toBeLessThan(5);
});

const cases = [
  { number: 2, rigs: ['caravan-cart', 'market-stall', 'storm-sand'],
    scenery: { 'salt-sack': 6, 'water-trough': 1, 'rest-stop-shelter': 1, trader: 1, harvester: 1, neighbour: 1 } },
  { number: 3, rigs: ['beacon-tower'],
    scenery: { 'guide-rope-line': 2, 'keeper-hut': 1, 'beacon-keeper': 1, harvester: 1, trader: 1 } },
] as const;

for (const { number, rigs, scenery } of cases) {
  const scenePath = 'assets/bake/case' + number + '.json';
  const readScene = () => sceneSchema.parse(JSON.parse(readFileSync(scenePath, 'utf8')));

  it('binds every case ' + number + ' shard, fits its hull volume, and measures its actual fracture faces and floor clearance', async () => {
    const film = track(number), scene = readScene();
    const sources = new Map(scene.breaks.flatMap(g => g.pieces.map(p => [p.id, p] as const)));
    const intact = await Promise.all(rigs.map(name => loadScene('public/assets/pieces/' + name + '-rig.glb')));
    const libraries = await Promise.all(rigs.map(name => loadScene('public/assets/pieces/' + name + '.glb')));
    const nodes = new Map(libraries.flatMap(root => root.children.map(node => [node.name, node] as const)));
    const pieces = film.breaks.flatMap(g => g.pieces);
    expect([...nodes.keys()].sort()).toEqual(pieces.map(p => p.id).sort());
    let triangles = intact.reduce((n, root) => n + measure(root).triangles, 0);
    for (const [name, count] of Object.entries(scenery)) {
      triangles += manifest.models.find(m => m.name === name)!.triangles * count;
    }
    await rapier.init();
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    try {
      for (const group of film.breaks) {
        // The deposit binds the manifest's model root. Structural releases bind named intact children.
        if (group.objectId !== 'storm-sand') {
          expect(intact.some(root => root.getObjectByName(group.objectId)), group.objectId).toBe(true);
        }
        for (const p of group.pieces) {
          const node = nodes.get(p.id)!;
          const m = measure(node);
          triangles += m.triangles;
          expect(node.position.distanceTo(new Vector3().fromArray(p.frames[0])), p.id).toBeLessThan(0.0001);
          expect(node.quaternion.angleTo(new Quaternion().fromArray(p.frames[0], 3)), p.id).toBeLessThan(0.0001);
          const volume = sources.get(p.id)!.hulls.reduce((sum, h) => sum + polytope(world, h).volume, 0);
          expect(volume / m.volume, p.id).toBeGreaterThanOrEqual(0.90);
          expect(volume / m.volume, p.id).toBeLessThanOrEqual(1.01);
          if (group.objectId !== 'storm-sand') {
            const normals: Vector3[] = [];
            for (const face of m.inner) {
              const normal = face.getNormal(new Vector3());
              if (!normals.some(n => n.angleTo(normal) < Math.PI / 180)) normals.push(normal);
            }
            expect(normals.length, p.id).toBeGreaterThan(0);
            if (group.kind === 'snap') {
              expect(normals.length, p.id).toBeGreaterThanOrEqual(12);
              expect(Math.max(...normals.flatMap(n => normals.map(v => v.angleTo(n)))), p.id).toBeGreaterThan(35 * Math.PI / 180);
            } else {
              if (p.id === 'cart-axle') {
                expect(normals.some(n => n.dot(normals[0]) < -0.99999)).toBe(true);
              }
              for (const n of normals) expect(Math.abs(n.dot(normals[0])), p.id).toBeGreaterThan(0.99999);
            }
          }
          const rest = p.frames.at(-1)!;
          for (const held of p.frames.slice(-film.fps / 2)) expect(held, p.id).toEqual(rest);
          node.position.fromArray(rest);
          node.quaternion.fromArray(rest, 3);
          node.updateMatrixWorld(true);
          expect(lowestVertex(node), p.id).toBeGreaterThanOrEqual(-0.005);
        }
      }
    } finally { world.free(); }
    expect(pieces.length).toBeLessThanOrEqual(400);
    expect(triangles).toBeLessThanOrEqual(150_000);
  });

  it('keeps case ' + number + ' releases clear and leaves no upwind landing', async () => {
    const film = track(number), scene = readScene();
    const releases = [...new Set(film.breaks.map(g => g.breakFrame))];
    const checks = await contacts(film, scene, [...releases, film.frameCount - 1]);
    for (const check of checks) {
      const limit = check.frame === film.frameCount - 1 ? 0.005 : 0.002;
      expect(check.maxDepth, `frame ${check.frame}, ${check.pair}`).toBeLessThanOrEqual(limit);
    }
    expect(motion(film, scene.wind.direction).filter(p => p.drift < -0.1)).toEqual([]);
  });

  it('reproduces the shipped case ' + number + ' recording in two fresh processes', () => {
    const out = mkdtempSync(join(tmpdir(), 'fracture-bake-'));
    onTestFinished(() => rmSync(out, { recursive: true, force: true }));
    const shipped = readFileSync('public/assets/tracks/case' + number + '.json');
    for (const name of ['first', 'second']) {
      const path = join(out, name + '.json');
      execFileSync(process.execPath, ['tools/fracture/record.mjs', scenePath, path]);
      expect(readFileSync(path).equals(shipped), name).toBe(true);
    }
  }, 300_000);
}

it('leaves a visible sand layer resting directly on both fallen structures', async () => {
  const shards = track(2).breaks.flatMap(g => g.pieces);
  const sand = await loadScene('public/assets/pieces/storm-sand.glb');
  const ray = new Raycaster();
  for (const [model, id] of [['caravan-cart', 'cart-bed'], ['market-stall', 'stall-canopy']]) {
    const wood = (await loadScene('public/assets/pieces/' + model + '.glb')).getObjectByName(id)!;
    const cap = sand.getObjectByName(id + '-sand')!;
    for (const obj of [wood, cap]) {
      const rest = shards.find(p => p.id === obj.name)!.frames.at(-1)!;
      obj.position.fromArray(rest);
      obj.quaternion.fromArray(rest, 3);
      obj.updateMatrixWorld(true);
    }
    let covered = 0;
    for (const dx of [-0.25, 0, 0.25]) for (const dz of [-0.15, 0, 0.15]) {
      ray.set(new Vector3(cap.position.x + dx, 8, cap.position.z + dz), new Vector3(0, -1, 0));
      const ground = ray.intersectObject(wood)[0], drift = ray.intersectObject(cap)[0];
      if (ground && drift && ground.distance > drift.distance && ground.distance - drift.distance < 0.12) covered++;
    }
    expect(covered, id).toBeGreaterThanOrEqual(6);
  }
});

it('cuts the southwest guy on one plane and leaves both faces exposed near the stake', async () => {
  const library = await loadScene('public/assets/pieces/beacon-tower.glb');
  const film = track(3);
  const cut = film.breaks.find(g => g.objectId === 'guySW')!;
  const [tail, length] = cut.pieces.map(p => measure(library.getObjectByName(p.id)!).inner);
  const face = tail[0];
  const normal = face.getNormal(new Vector3());
  for (const t of [...tail, ...length]) {
    for (const v of [t.a, t.b, t.c]) expect(Math.abs(v.clone().sub(face.a).dot(normal))).toBeLessThan(0.00002);
  }
  expect(normal.dot(length[0].getNormal(new Vector3()))).toBeLessThan(-0.99999);
  const center = face.getMidpoint(new Vector3());
  expect(center.distanceTo(new Vector3(-2.26, 1.04, 2.26))).toBeLessThan(0.06);

  const rig = await loadScene('public/assets/pieces/beacon-tower-rig.glb');
  for (const p of film.breaks.flatMap(group => group.pieces)) {
    const node = library.getObjectByName(p.id)!, final = p.frames.at(-1)!;
    node.position.fromArray(final);
    node.quaternion.fromArray(final, 3);
    node.updateMatrixWorld(true);
  }
  const eye = new Vector3(-5, 3.2, -5);
  for (const p of cut.pieces) {
    const cap = measure(library.getObjectByName(p.id)!).inner[0].getMidpoint(new Vector3());
    expect(Math.hypot(cap.x + 2.56, cap.z - 2.56), p.id).toBeLessThan(1.5);
    expect(cap.y, p.id).toBeGreaterThan(0);
    const ray = new Raycaster(eye, cap.clone().sub(eye).normalize());
    const hit = ray.intersectObjects([library, rig.getObjectByName('foundations')!])[0];
    expect(hit?.point.distanceTo(cap), p.id).toBeLessThan(0.0001);
  }
});
