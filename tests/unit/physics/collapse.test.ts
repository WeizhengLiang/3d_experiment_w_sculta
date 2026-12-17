import { readFileSync } from 'node:fs';
import { Box3, BoxGeometry, Group, InstancedMesh, Raycaster, Vector3, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene } from 'three/webgpu';
import { afterEach, expect, it, onTestFinished, vi } from 'vitest';
import { CaseFlow } from '../../../src/case/flow';
import { caseSchema } from '../../../src/case/schema';
import { GameClock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type GameContext, type GameSystem } from '../../../src/core/system';
import { collapseTrackSchema } from '../../../src/physics/track';
import physics from '../../../src/physics/system';
import pumpHouse from '../../fixtures/pump-house.json';

const system: GameSystem = physics;
const track = {
  version: 1, fps: 60, frameCount: 4,
  breaks: [{
    objectId: 'stack', kind: 'cut', material: 'wood', breakFrame: 1,
    pieces: [{
      id: 'top', halfExtents: [0.5, 0.5, 0.5], innerFaces: [3],
      frames: [[2, 3, 4, 0, 0, 0, 1], [3, 2, 4, 0, 0.6, 0, 0.8], [4, 1, 4, 0, 1, 0, 0]],
    }], debris: [],
  }],
  impacts: [{ frame: 2, objectId: 'top', speed: 4, material: 'wood', at: [3, 2, 4] }],
};

function setup(data: unknown = track) {
  const events = new EventBus();
  const state = new StateMachine(events);
  const scene = new Scene();
  const outer = new MeshStandardMaterial();
  const inner = new MeshStandardMaterial();
  const intact = new Mesh(new BoxGeometry(), outer);
  intact.name = 'stack';
  intact.position.set(2, 3, 4);
  scene.add(intact);
  const material = vi.fn(() => inner);
  const ctx: GameContext = {
    get renderer(): never { throw new Error('No renderer'); },
    get uiRoot(): never { throw new Error('No DOM'); },
    clock: new GameClock(dt => system.fixedUpdate?.(ctx, dt)),
    services: new ServiceRegistry(), events, state, scene, camera: new PerspectiveCamera(),
    settings: settingsStore, save: saveStore, tier: 'webgl2',
  };
  ctx.services.provide('wind', { direction: [0, 0, 0], intensity: 0, sample: () => [0, 0, 0] });
  ctx.services.provide('look', { setLight() {}, setFocus() {}, material });
  ctx.services.provide('diorama', {
    object: id => scene.getObjectByName(id), current: () => null, load: async () => { throw new Error(); },
  });
  const fetchTrack = vi.fn(async () => Response.json(data));
  vi.stubGlobal('fetch', fetchTrack);
  system.init(ctx);
  state.goto('title');
  return { ctx, collapse: ctx.services.get('collapse'), intact, outer, inner, material, fetchTrack };
}

afterEach(() => { system.dispose?.(); vi.unstubAllGlobals(); });

it('prevents a prepare on title from loading the track or the physics engine', async () => {
  const { collapse, fetchTrack } = setup();
  await expect(collapse.prepare('test')).rejects.toThrow(/title/);
  expect(fetchTrack).not.toHaveBeenCalled();
});

it.each(['./assets/tracks/pump.json?v=2', '/tracks/stack?take=1'])('loads the case storm track URL %s verbatim', async url => {
  const { ctx, collapse, fetchTrack } = setup();
  ctx.state.goto('hub');
  await collapse.prepare(url);
  expect(fetchTrack).toHaveBeenCalledWith(url, expect.anything());
});

it('fetches and parses a case track with an opening hold once, then plays the moved hold', async () => {
  const group = track.breaks[0];
  // Samples for frames 1-7. The piece rests at x = 3 on frames 2-4, so frames 3-4 can move to the opening.
  const frames = [2, 3, 3, 3, 4, 5, 6].map(x => [x, 3, 4, 0, 0, 0, 1]);
  const { ctx, intact, fetchTrack } = setup({
    ...track, frameCount: 8, breaks: [{ ...group, pieces: [{ ...group.pieces[0], frames }] }],
  });
  const parse = vi.spyOn(collapseTrackSchema, 'parse');
  onTestFinished(() => parse.mockRestore());
  vi.spyOn(ctx.services.get('diorama'), 'load').mockResolvedValue({
    id: 'held', sizeM: [8, 6], models: [], light: 'calm',
    camera: { target: [2, 1, 3], distance: 10, pitchDeg: 45, yawDeg: 0, orbitLimitDeg: 90, zoom: [1, 2] },
  });
  const data = caseSchema.parse({ ...pumpHouse, storm: { ...pumpHouse.storm, trackUrl: './tracks/held.json#openingHold=3-5' } });
  const flow = new CaseFlow(ctx, data);
  onTestFinished(() => flow.dispose());
  const impacts: number[] = [];
  ctx.events.on('impact', () => impacts.push(Math.round(ctx.clock.elapsedSeconds * 60)));
  ctx.state.goto('hub');
  await flow.start();
  expect(ctx.state.state).toBe('storm');
  expect(fetchTrack).toHaveBeenCalledOnce();
  expect(fetchTrack).toHaveBeenCalledWith('./tracks/held.json', expect.anything());
  expect(parse).toHaveBeenCalledOnce();

  ctx.clock.step(2);
  expect(intact.visible).toBe(true);
  ctx.clock.step(1);
  expect(intact.visible).toBe(false);
  const top = ctx.scene.getObjectByName('top');
  if (!top) throw new Error('Missing piece');
  const xs = [top.position.x];
  for (let i = 0; i < 4; i++) {
    ctx.clock.step(1);
    xs.push(top.position.x);
  }
  expect(xs).toEqual([2, 3, 4, 5, 6]);
  expect(impacts).toEqual([4]);
});

it('batches a full cap of chips across face layouts and draws an uncut box once', async () => {
  const group = track.breaks[0];
  const debris = Array.from({ length: 300 }, (_, i) => ({
    id: 'chip' + i, halfExtents: [0.03, 0.04, 0.05],
    innerFaces: [0, 1, 2, 3, 4, 5].filter(face => (i & (1 << face)) !== 0),
    pose: [i / 5, 2, 0, 0, 0, 0, 1],
  }));
  const { ctx, collapse, outer, inner, intact } = setup({
    ...track, breaks: [{ ...group, pieces: [{ ...group.pieces[0], innerFaces: [] }], debris }],
  });
  ctx.state.goto('hub');
  await collapse.prepare('test');
  void collapse.play();
  ctx.clock.step(1);
  const piece = ctx.scene.getObjectByName('top');
  expect(piece).toBeInstanceOf(Mesh);
  if (!(piece instanceof Mesh)) throw new Error('Missing piece');
  expect(piece.material).toBe(outer);
  const batches: Mesh[] = [];
  ctx.scene.traverse(node => {
    if (node instanceof Mesh && node !== piece && node !== intact) batches.push(node);
  });
  expect(batches.map(batch => batch.material)).toEqual(expect.arrayContaining([inner, outer]));
  expect(batches.length).toBeLessThanOrEqual(2);
  expect(batches.every(batch => batch instanceof InstancedMesh && !batch.userData.objectId)).toBe(true);
  const ray = new Raycaster(new Vector3(0, 3, 0), new Vector3(0, -1, 0));
  expect(ray.intersectObjects(batches)).toHaveLength(0);
});

it.each(['play', 'skip'])('%s leaves the chip resting on the recorded platform at its final pose', async mode => {
  const group = track.breaks[0];
  const frames = Array.from({ length: 180 }, (_, i) => [Math.max(0, 2 - i / 10), 2, 0, 0, 0, 0, 1]);
  const { ctx, collapse, intact } = setup({
    ...track, frameCount: frames.length + 1, impacts: [], breaks: [{
      ...group, pieces: [{ ...group.pieces[0], frames }], debris: [{
        id: 'chip', halfExtents: [0.05, 0.05, 0.05], pose: [0, 4, 0, 0, 0, 0, 1], innerFaces: [],
      }],
    }],
  });
  ctx.state.goto('hub');
  await collapse.prepare('test');
  const done = collapse.play();
  if (mode === 'skip') collapse.skip();
  else ctx.clock.step(frames.length);
  await done;
  const bounds = new Box3();
  ctx.scene.traverse(node => {
    if (node instanceof Mesh && node !== intact && node.name !== 'top') {
      if (node instanceof InstancedMesh) node.computeBoundingBox();
      bounds.expandByObject(node);
    }
  });
  expect(bounds.min.y).toBeCloseTo(2.5, 2);
  expect(bounds.max.y).toBeCloseTo(2.6, 2);
});

it('swaps box faces on the break tick, follows both pauses, steps, and replays after skip', async () => {
  const { ctx, collapse, intact, outer, inner, material } = setup();
  const breaks = vi.fn();
  const impacts = vi.fn();
  ctx.events.on('break', breaks);
  ctx.events.on('impact', impacts);
  ctx.state.goto('hub');
  ctx.state.goto('caseIntro');
  await collapse.prepare('test');
  ctx.state.goto('storm');
  const done = collapse.play();
  expect(intact.visible).toBe(true);
  ctx.clock.pause();
  ctx.clock.advance(1);
  expect(breaks).not.toHaveBeenCalled();
  ctx.clock.step(1);
  expect(intact.visible).toBe(false);
  expect(breaks.mock.calls).toEqual([[{ objectId: 'stack', kind: 'cut', at: [2, 3, 4] }]]);
  const top = ctx.scene.getObjectByName('top');
  expect(top).toBeInstanceOf(Mesh);
  if (!(top instanceof Mesh)) throw new Error('Missing piece');
  expect(top.position.toArray()).toEqual([2, 3, 4]);
  expect(material).toHaveBeenCalledWith('wood', { inner: true });
  const faces = [];
  for (const group of top.geometry.groups) {
    for (let i = group.start; i < group.start + group.count; i += 6) {
      const face = Math.floor(top.geometry.index.getX(i) / 4);
      faces[face] = top.material[group.materialIndex];
    }
  }
  expect(top.geometry.groups).toHaveLength(2);
  expect(faces).toEqual([outer, outer, outer, inner, outer, outer]);
  system.frame?.(ctx, 0.5);
  expect(top.position.toArray()).toEqual([2.5, 2.5, 4]);
  system.frame?.(ctx, 0);
  ctx.state.goto('pause');
  ctx.clock.step(3);
  expect(top.position.toArray()).toEqual([2, 3, 4]);
  ctx.state.goto('storm');
  ctx.clock.step(1);
  expect(top.quaternion.toArray()).toEqual([0, 0.6, 0, 0.8]);
  expect(impacts.mock.calls).toEqual([[{ objectId: 'top', speed: 4, material: 'wood', at: [3, 2, 4] }]]);
  collapse.skip();
  await done;
  expect(top.position.toArray()).toEqual([4, 1, 4]);
  expect(top.quaternion.toArray()).toEqual([0, 1, 0, 0]);
  expect(breaks).toHaveBeenCalledTimes(1);
  const replay = collapse.play();
  expect(intact.visible).toBe(true);
  collapse.skip();
  await replay;
  expect(breaks).toHaveBeenCalledTimes(2);
  expect(impacts).toHaveBeenCalledTimes(1);
  expect(intact.visible).toBe(false);
  system.dispose?.();
  expect(intact.visible).toBe(true);
  expect(ctx.scene.getObjectByName('top')).toBeUndefined();
});

it('keeps a diorama model pickable through its recorded children in world space', async () => {
  const { ctx, collapse, intact } = setup();
  const root = new Group();
  root.name = 'stack';
  root.position.set(-4, 2, 6);
  root.rotation.y = 0.8;
  intact.name = 'intact';
  root.add(intact);
  ctx.scene.add(root);
  ctx.state.goto('hub');
  await collapse.prepare('test');
  const done = collapse.play();
  collapse.skip();
  await done;
  const top = root.getObjectByName('top');
  expect(top).toBeDefined();
  expect(root.visible).toBe(true);
  expect(intact.visible).toBe(false);
  const at = top!.getWorldPosition(new Vector3());
  expect(at.distanceTo(new Vector3(4, 1, 4))).toBeLessThan(1e-10);
  system.dispose?.();
  expect(intact.visible).toBe(true);
  expect(root.children).toEqual([intact]);
});

it('applies every shipped sample exactly when stepped on the game clock', async () => {
  const data = collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/test/track.json', 'utf8')));
  const { ctx, collapse, intact } = setup(data);
  ctx.state.goto('hub');
  await collapse.prepare('test');
  ctx.clock.pause();
  const done = collapse.play();
  for (let frame = 0; frame < data.frameCount; frame++) {
    if (frame) ctx.clock.step(1);
    system.frame?.(ctx, 0);
    const [group] = data.breaks;
    expect(intact.visible).toBe(frame < group.breakFrame);
    if (frame < group.breakFrame) continue;
    for (const piece of group.pieces) {
      const mesh = ctx.scene.getObjectByName(piece.id)!;
      expect([...mesh.position.toArray(), ...mesh.quaternion.toArray()]).toEqual(piece.frames[frame - group.breakFrame]);
    }
  }
  await done;
});

it('shares a rolling budget of 30 impacts between recorded hits and live debris', async () => {
  const data = structuredClone(track);
  const group = data.breaks[0];
  data.frameCount = 130;
  group.breakFrame = 0;
  group.pieces[0].frames = Array.from({ length: 130 }, () => [2, 3, 4, 0, 0, 0, 1]);
  const hits = [59, 60, 118, 119].flatMap(frame =>
    Array.from({ length: 30 }, () => ({ ...track.impacts[0], frame })));
  const { ctx, collapse } = setup({
    ...data, impacts: hits, breaks: [{ ...group, debris: [{
      id: 'falling-chip', halfExtents: [0.05, 0.05, 0.05], innerFaces: [], pose: [0, 12, 0, 0, 0, 0, 1],
    }] }],
  });
  const frames: number[] = [];
  ctx.events.on('impact', () => frames.push(Math.round(ctx.clock.elapsedSeconds * 60)));
  ctx.state.goto('hub');
  await collapse.prepare('test');
  const done = collapse.play();
  ctx.clock.step(129);
  await done;
  expect(frames.filter(t => t === 59)).toHaveLength(30);
  expect(frames.filter(t => t === 119)).toHaveLength(30);
  for (const start of frames) expect(frames.filter(t => t >= start && t < start + 60).length).toBeLessThanOrEqual(30);
});

it('can skip directly from a break listener without restoring an earlier pose', async () => {
  const { ctx, collapse } = setup();
  ctx.state.goto('hub');
  await collapse.prepare('test');
  ctx.events.on('break', () => collapse.skip());
  const done = collapse.play();
  ctx.clock.step(1);
  await done;
  expect(ctx.scene.getObjectByName('top')!.position.toArray()).toEqual([4, 1, 4]);
});

it('rejects a superseded preparation and plays the most recent track', async () => {
  const { ctx, collapse, fetchTrack } = setup();
  ctx.state.goto('hub');
  let respond!: (response: Response) => void;
  fetchTrack.mockImplementationOnce(() => new Promise<Response>(resolve => { respond = resolve; }));
  const first = collapse.prepare('old');
  await collapse.prepare('test');
  respond(Response.json(track));
  await expect(first).rejects.toMatchObject({ name: 'AbortError' });
  const done = collapse.play();
  collapse.skip();
  await done;
  expect(ctx.scene.getObjectByName('top')!.position.toArray()).toEqual([4, 1, 4]);
});

it('validates pose counts, unique piece identities, and the 400 recorded piece budget', () => {
  const group = track.breaks[0], [piece] = group.pieces;
  function valid(pieces: typeof group.pieces) {
    return collapseTrackSchema.safeParse({ ...track, breaks: [{ ...group, pieces }] }).success;
  }
  expect(valid([{ ...piece, frames: [] }])).toBe(false);
  expect(valid([{ ...piece, frames: piece.frames.slice(0, 2) }])).toBe(false);
  expect(valid([piece, piece])).toBe(false);
  const full = [piece, ...Array.from({ length: 399 }, (_, i) => ({ ...piece, id: String(i) }))];
  expect(valid(full)).toBe(true);
  expect(valid([...full, { ...piece, id: 'over' }])).toBe(false);
});
