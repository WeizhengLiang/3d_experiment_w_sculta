import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { Box3, Line3, MathUtils, Mesh, Ray, Scene, Triangle, Vector3 } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it } from 'vitest';
import case1 from '../../../content/cases/case1.json';
import case2 from '../../../content/cases/case2.json';
import raw from '../../../content/cases/case3.json';
import manifest from '../../../content/dioramas/beacon-tower.json';
import hub from '../../../content/dioramas/hub.json';
import en from '../../../content/strings/en.json';
import zh from '../../../content/strings/zh-Hans.json';
import models from '../../../public/assets/manifest.json';
import { loadCase } from '../../../src/case/lib/catalog';
import { authoredCaseSchema, type AuthoredCase } from '../../../src/case/lib/data';
import { solveCase } from '../../../src/case/solver';
import { createCaseSystem } from '../../../src/case/system';
import { GameClock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { loadSave, saveGame } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type GameContext } from '../../../src/core/system';
import { collapseTrackSchema } from '../../../src/physics/track';
import { dioramaSchema } from '../../../src/scene/manifest';
import { memoryStorage } from './storage';

// Case 3, the beacon tower (issue #25). The case content test for cases 1 and 2 lives
// under tests/unit/case; this one sits with the ending's state tests.
const english: Record<string, string> = en;
const chinese: Record<string, string> = zh;
const data = authoredCaseSchema.parse(raw);
const diorama = dioramaSchema.parse(manifest);
const track = (n: number) => collapseTrackSchema.parse(JSON.parse(readFileSync(`public/assets/tracks/case${n}.json`, 'utf8')));
const group = (n: number, pieceId: string) => track(n).breaks.find(g => g.pieces.some(p => p.id === pieceId))!;
const clue = (id: string) => data.clues.find(c => c.id === id)!;

it('passes the schema and the solver with 6-8 clues, 4 villagers and at least 4 causes', () => {
  const errors = solveCase(data, english);
  expect(errors).toEqual([]);
  expect(solveCase(data, chinese)).toEqual([]);
  expect(data.clues.length).toBeGreaterThanOrEqual(6);
  expect(data.clues.length).toBeLessThanOrEqual(8);
  expect(data.characters).toHaveLength(4);
  expect(data.causes.length).toBeGreaterThanOrEqual(4);
  expect(hub.caseMarkers.at(-1)?.caseId).toBe(data.id);
  console.info(`solveCase(${data.id}) = ${JSON.stringify(errors)}; unique cause = ${data.answer.causeId}; ` +
    `${data.clues.length} clues, ${data.characters.length} villagers, ${data.statements.length} statements, ${data.causes.length} causes`);
});

it('needs the snapped-against-cut rule: the cut rope end against the torn ones in the recording', () => {
  const cut = clue('clean-cut'), torn = clue('torn-guy');
  expect([cut.kind, torn.kind]).toEqual(['break', 'break']);
  expect(group(3, cut.objectId)).toMatchObject({ objectId: 'guySW', kind: 'cut' });
  expect(group(3, torn.objectId)).toMatchObject({ kind: 'snap' });
  // The rope was cut before the frame or any other guy gave way.
  const cutFrame = group(3, cut.objectId).breakFrame;
  for (const other of track(3).breaks.filter(g => g.objectId !== 'guySW')) expect(other.breakFrame).toBeGreaterThan(cutFrame);
  expect(data.answer.links).toContainEqual({ statementId: 'gale-snapped', clueId: 'clean-cut' });
  expect(data.causes.find(c => c.id === 'gale')?.ruledOutBy).toEqual(['clean-cut']);
  expect(data.causes.find(c => c.id === data.answer.causeId)?.supportedBy).toContain('clean-cut');
});

/** Clues a correct submission shows: each linked clue, and each clue that unlocks a linked statement. */
function cluesBehindAnswer(data: AuthoredCase) {
  const needed = new Set(data.answer.links.flatMap(({ statementId, clueId }) =>
    [clueId, ...(data.statements.find(s => s.id === statementId)?.unlockedBy ?? [])]));
  for (const id of needed) for (const required of data.clues.find(c => c.id === id)?.requires ?? []) needed.add(required);
  return needed;
}

it.each([case1, case2, raw].map(file => authoredCaseSchema.parse(file)))(
  '$id: the winning deduction shows every clue for its cause and one against each other cause',
  data => {
    const needed = cluesBehindAnswer(data);
    const answer = data.causes.find(c => c.id === data.answer.causeId)!;
    for (const id of answer.supportedBy) expect(needed.has(id), `${id} supports ${answer.id}`).toBe(true);
    for (const cause of data.causes.filter(c => c !== answer)) {
      expect(cause.ruledOutBy.some(id => needed.has(id)), `${cause.id} is ruled out`).toBe(true);
    }
  },
);

/** The case runtime with stand-in services, opened on the beacon tower and left in investigate. */
async function beaconRuntime() {
  const storage = memoryStorage();
  const system = createCaseSystem(async id => loadCase(id));
  const events = new EventBus();
  const clock = new GameClock(step => system.fixedUpdate(ctx, step));
  const ctx: GameContext = {
    events, clock, state: new StateMachine(events), services: new ServiceRegistry(), tier: 'webgl2',
    save: { load: () => loadSave(storage), save: progress => saveGame(progress, storage) },
    settings: settingsStore, scene: new Scene() as unknown as GameContext['scene'],
    get renderer(): never { throw new Error('No renderer in this test'); },
    get camera(): never { throw new Error('No camera in this test'); },
    get uiRoot(): never { throw new Error('No UI in this test'); },
  };
  ctx.services.provide('picking', { setClickable() {}, focus() {} });
  system.init(ctx);
  ctx.services.provide('collapse', { async prepare() {}, async play() {}, skip() {} });
  ctx.services.provide('diorama', { load: async () => diorama, current: () => diorama, object: () => undefined });
  ctx.services.provide('look', { setLight() {}, setFocus() {}, material() { throw new Error('No materials in this test'); } });
  ctx.services.provide('audio', { async unlock() {}, setStormIntensity() {}, ui() {}, voice() {} });
  ctx.state.goto('title');
  ctx.state.goto('hub');
  const runtime = ctx.services.get('caseRuntime');
  await runtime.start(data.id);
  clock.step(data.storm.durationS * 60 + 1);
  await new Promise(resolve => setTimeout(resolve));
  expect(ctx.state.state).toBe('investigate');
  return { ctx, runtime };
}

it('rejects the right answer until every clue it rests on is in the notebook', async () => {
  const { ctx, runtime } = await beaconRuntime();
  const examine = (...ids: string[]) => {
    if (ctx.state.state === 'deduce') ctx.state.goto('investigate');
    for (const id of ids) runtime.findClue(id);
    for (const statement of runtime.view().statements) if (statement.unlocked) runtime.hear(statement.id);
    ctx.state.goto('deduce');
    return runtime.submit(data.answer.causeId, data.answer.links);
  };
  // The three contradictions alone leave Rafi's claim and Ira's account unheard.
  const early = examine('clean-cut', 'pump-bolt', 'bed-drift');
  expect(early.correct).toBe(false);
  expect(early.wrongLinks).toEqual([
    { statementId: 'gale-snapped', clueId: 'clean-cut' }, { statementId: 'stood-until-the-front', clueId: 'bed-drift' },
  ]);
  expect(examine('old-axle').correct).toBe(false);
  expect(examine('early-claims').correct).toBe(false);
  expect(examine('lamp-downwind').correct).toBe(false);
  expect(examine('sealed-knife')).toMatchObject({ correct: true, wrongLinks: [] });
  expect(ctx.state.state).toBe('caseResult');
  expect([...cluesBehindAnswer(data)].sort()).toEqual(data.clues.map(c => c.id).filter(id => id !== 'torn-guy').sort());
});

/** What each language's notebook says for a clue of any case. */
const notes = (file: { clues: { id: string; textId: string }[] }, id: string) => {
  const { textId } = file.clues.find(c => c.id === id)!;
  return { en: english[textId], zh: chinese[textId] };
};

it('rests one contradiction on what the pump house established: a bolt rusted almost through', () => {
  expect(data.answer.links).toContainEqual({ statementId: 'rusted-ring', clueId: 'pump-bolt' });
  // Nobody reaches the tower without that observation: the pump house's own answer needs it.
  expect(cluesBehindAnswer(authoredCaseSchema.parse(case1))).toContain('bolt-core');
  for (const { en, zh } of [notes(case1, 'bolt-core'), notes(raw, 'pump-bolt')]) {
    expect(en).toMatch(/almost to the middle/);
    expect(zh).toMatch(/几乎.*中心/);
  }
  expect(notes(raw, 'pump-bolt').en).toContain('pump house');
  expect(group(1, 'keeperBolt-03')).toMatchObject({ objectId: 'keeperBolt', kind: 'snap' });
  expect(data.causes.find(c => c.id === 'rust')?.ruledOutBy).toEqual(['pump-bolt']);
});

it('rests one contradiction on what the caravan stop established: sand over the fallen cart', () => {
  const link = { statementId: 'stood-until-the-front', clueId: 'bed-drift' };
  expect(data.answer.links).toContainEqual(link);
  // The clue is the caravan stop's own, and that case's answer cannot be given without it.
  expect(case2.clues.find(c => c.id === link.clueId)).toMatchObject({ kind: 'layer', objectId: 'cart-bed-sand' });
  expect(case2.answer.links.map(l => l.clueId)).toContain(link.clueId);
  expect(hub.caseMarkers.map(m => m.caseId).indexOf('caravan-stop')).toBe(hub.caseMarkers.length - 2);
  // Both notebooks record the same observation, and only the later one adds what it proves.
  for (const { en, zh } of [notes(case2, 'bed-drift'), notes(raw, 'bed-drift')]) {
    expect(en).toMatch(/ridge of fine sand.*across the tipped boards.*[Bb]are wood.*directly underneath/);
    expect(zh).toMatch(/细沙.*在倾斜的木板上.*下面就是光木板/);
  }
  expect(notes(raw, 'bed-drift').en).toContain('caravan stop');
  expect(notes(raw, 'bed-drift').zh).toContain('商队驿站');
  // The recording agrees: the cart is down long before the sand lands on it.
  expect(group(2, 'cart-bed').breakFrame).toBeLessThan(group(2, 'cart-bed-sand').breakFrame);
  // Nothing found at the tower can stand in for it. Rafi's statement is about when the cart fell.
  expect(data.statements.find(s => s.id === link.statementId)?.contradictedBy).toEqual(['bed-drift']);
});

it('rejects the deduction when the caravan stop clue is missing or swapped for the axle', async () => {
  const { ctx, runtime } = await beaconRuntime();
  for (const { id } of data.clues) if (id !== 'bed-drift') runtime.findClue(id);
  for (const statement of runtime.view().statements) runtime.hear(statement.id);
  ctx.state.goto('deduce');
  const { causeId, links } = data.answer;
  const caravan = links.find(link => link.clueId === 'bed-drift')!;
  expect(runtime.submit(causeId, links)).toMatchObject({ correct: false, wrongLinks: [caravan] });
  expect(runtime.submit(causeId, links.filter(link => link !== caravan)).correct).toBe(false);
  const swapped = { ...caravan, clueId: 'old-axle' };
  expect(runtime.submit(causeId, links.map(link => link === caravan ? swapped : link)))
    .toMatchObject({ correct: false, wrongLinks: [swapped] });
  ctx.state.goto('investigate');
  runtime.findClue('bed-drift');
  ctx.state.goto('deduce');
  expect(runtime.submit(causeId, links).correct).toBe(true);
});

it('gives each linked statement one contradicting clue, so no fair link is refused', () => {
  for (const { statementId, clueId } of data.answer.links) {
    expect(data.statements.find(s => s.id === statementId)?.contradictedBy, statementId).toEqual([clueId]);
  }
});

it('leaves the cut axle to the tower, and has it rule out bad luck', () => {
  expect(english[clue('old-axle').textId]).toContain('caravan stop');
  expect(group(2, 'cart-axle')).toMatchObject({ objectId: 'cart-bearing', kind: 'cut' });
  // The caravan notebook places the failure at the hub but leaves how the axle came apart to this case.
  for (const { textId } of case2.clues) {
    expect(english[textId], textId).not.toMatch(/pull/i);
    expect(chinese[textId], textId).not.toMatch(/脱出/);
  }
  expect(english['caravan.clue.wheel.text']).toMatch(/whole|sound/);
  expect(english['caravan.clue.wheel.text']).toContain('hub');
  expect(data.causes.find(c => c.id === 'bad-luck')?.ruledOutBy).toContain('old-axle');
  expect(data.causes.find(c => c.id === data.answer.causeId)?.supportedBy).toEqual(expect.arrayContaining(['old-axle', 'bed-drift']));
});

it('rules the keeper out in both languages: the accused knife has been sealed in since before the ropes were cut', () => {
  const keeper = data.causes.find(c => c.id === 'keeper-cut')!;
  expect(keeper.ruledOutBy).toEqual(['sealed-knife']);
  const knife = notes(raw, 'sealed-knife');
  // The accusation names the knife, so the state of that knife answers it.
  expect(english[keeper.textId]).toMatch(/hook knife/);
  expect(chinese[keeper.textId]).toMatch(/钩刀/);
  expect(knife.en).toMatch(/hook knife, the only blade kept at the tower/);
  expect(knife.zh).toMatch(/钩刀是塔上.*唯一/);
  // The crust took weeks to grow and is unbroken, so the knife was not drawn at any time tonight...
  expect(knife.en).toMatch(/crust.*sheath.*weeks.*without a crack/);
  expect(knife.zh).toMatch(/刀鞘.*盐壳.*星期.*没有一丝裂纹/);
  // ...and the rope was cut tonight, whether before or after the first dust.
  expect(knife.en).toMatch(/not left its sheath tonight.*four ropes.*whole when the storm began/);
  expect(knife.zh).toMatch(/今晚.*没有出过鞘.*四根拉索.*完好/);
});

it('places the tower where it was baked and names every clue piece and villager in both languages', async () => {
  const bake = JSON.parse(readFileSync('assets/bake/case3.json', 'utf8'));
  const tower = diorama.models.find(m => m.id === 'beacon-tower')!;
  expect([...tower.at, tower.rotDeg[1]]).toEqual([...bake.models[0].at, bake.models[0].yaw]);
  expect(tower.breakable?.piecesUrl).toBe('./assets/pieces/beacon-tower.glb');
  const { json } = await new NodeIO().binaryToJSON(readFileSync('public/assets/pieces/beacon-tower.glb'));
  const pieces = tower.breakable?.clickablePieces ?? {};
  for (const id of Object.keys(pieces)) expect(json.nodes?.some(node => node.name === id && node.mesh !== undefined), id).toBe(true);
  expect(diorama.models.some(m => m.url.startsWith('data:'))).toBe(false);
  for (const id of [...data.clues.map(c => c.objectId), ...data.characters.map(c => c.id)]) {
    const model = diorama.models.find(m => m.id === id);
    const nameId = pieces[id] ?? (model?.clickable ? model.nameId : undefined);
    expect(nameId, id).toBeDefined();
    expect(english[nameId!], id).toBeTruthy();
    expect(chinese[nameId!], id).toMatch(/\p{Script=Han}/u);
  }
  // Picking a villager opens the dialogue with the character of the same id.
  for (const actor of data.characters) {
    const model = diorama.models.find(m => m.id === actor.id);
    expect(model?.url, actor.id).toBe(actor.figure.modelUrl);
    expect(model?.nameId, actor.id).toBe(actor.nameId);
  }
});

it('keeps the scenery clear of the falling tower and the scene inside the triangle budget', () => {
  // Every recorded sample of every piece, widened by its half extents.
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const g of track(3).breaks) for (const p of g.pieces) {
    const reach = Math.max(...p.halfExtents);
    for (const [x, , z] of p.frames) {
      minX = Math.min(minX, x - reach); maxX = Math.max(maxX, x + reach);
      minZ = Math.min(minZ, z - reach); maxZ = Math.max(maxZ, z + reach);
    }
  }
  for (const model of diorama.models.filter(m => m.id !== 'beacon-tower')) {
    const [x, , z] = model.at;
    const inside = x > minX - 0.5 && x < maxX + 0.5 && z > minZ - 0.5 && z < maxZ + 0.5;
    expect(inside, `${model.id} at ${x}, ${z}`).toBe(false);
  }
  const count = (url: string) => models.models.find(m => `./assets/models/${m.name}.glb` === url)?.triangles;
  let triangles = 0;
  for (const model of diorama.models) {
    if (model.breakable) continue;
    expect(count(model.url), model.url).toBeGreaterThan(0);
    triangles += count(model.url)!;
  }
  // The intact tower and its pieces: the shipped allowance from assets/README.md.
  triangles += 2 * models.models.find(m => m.name === 'beacon-tower')!.triangles + 9_474;
  console.info(`beacon-tower diorama: about ${triangles.toLocaleString('en')} triangles`);
  expect(triangles).toBeLessThanOrEqual(150_000);
});

type Placed = { id: string; box: Box3; triangles: { triangle: Triangle; box: Box3; node: string }[] };

/** A manifest model's triangles in world space, placed as the scene loader places it. */
async function placed(model: (typeof diorama.models)[number]): Promise<Placed> {
  const glb = Uint8Array.from(readFileSync('public/' + model.url.replace(/^\.\//, '')));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer, '');
  scene.position.fromArray(model.at);
  scene.rotation.set(...model.rotDeg.map(MathUtils.degToRad) as [number, number, number]);
  scene.updateMatrixWorld(true);
  const triangles: Placed['triangles'] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const { index, attributes } = node.geometry;
    const corner = (i: number) => new Vector3()
      .fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    for (let i = 0; i < (index ?? attributes.position).count; i += 3) {
      const triangle = new Triangle(corner(i), corner(i + 1), corner(i + 2));
      triangles.push({ triangle, box: new Box3().setFromPoints([triangle.a, triangle.b, triangle.c]), node: node.name });
    }
  });
  return { id: model.id, triangles, box: triangles.reduce((box, t) => box.union(t.box), new Box3()) };
}

const edges = (t: Triangle) => [[t.a, t.b], [t.b, t.c], [t.c, t.a]] as const;
function crosses([from, to]: readonly [Vector3, Vector3], t: Triangle) {
  const length = from.distanceTo(to);
  const ray = new Ray(from, to.clone().sub(from).divideScalar(length));
  const hit = ray.intersectTriangle(t.a, t.b, t.c, false, new Vector3());
  return hit !== null && hit.distanceTo(from) <= length;
}
function segmentGap([a, b]: readonly [Vector3, Vector3], [c, d]: readonly [Vector3, Vector3]) {
  const length = a.distanceTo(b);
  const onFirst = new Vector3(), onSecond = new Vector3();
  const squared = new Ray(a, b.clone().sub(a).divideScalar(length)).distanceSqToSegment(c, d, onFirst, onSecond);
  if (onFirst.distanceTo(a) <= length) return Math.sqrt(squared);
  const line = new Line3(c, d);
  return Math.min(...[a, b].map(end => line.closestPointToPoint(end, true, new Vector3()).distanceTo(end)));
}
/** The exact gap between two triangles: zero when one passes through the other. */
function gap(p: Triangle, q: Triangle) {
  if (edges(p).some(edge => crosses(edge, q)) || edges(q).some(edge => crosses(edge, p))) return 0;
  const corner = (t: Triangle, point: Vector3) => t.closestPointToPoint(point, new Vector3()).distanceTo(point);
  return Math.min(...[p.a, p.b, p.c].map(point => corner(q, point)), ...[q.a, q.b, q.c].map(point => corner(p, point)),
    ...edges(p).flatMap(e => edges(q).map(f => segmentGap(e, f))));
}

it('keeps every model mesh, villagers included, apart from the others', async () => {
  // Clue objects and villagers must read as separate things, so no two models come within 20 cm.
  const clearance = 0.2;
  const scene = await Promise.all(diorama.models.map(placed));
  const gaps: string[] = [];
  for (const [i, a] of scene.entries()) for (const b of scene.slice(i + 1)) {
    if (!a.box.clone().expandByScalar(clearance).intersectsBox(b.box)) continue;
    const near = (from: Placed, to: Placed) => from.triangles.filter(t => t.box.clone().expandByScalar(clearance).intersectsBox(to.box));
    const nearB = near(b, a);
    let closest = { distance: Infinity, nodes: '' };
    for (const p of near(a, b)) {
      const reach = p.box.clone().expandByScalar(clearance);
      for (const q of nearB) {
        if (!reach.intersectsBox(q.box)) continue;
        const distance = gap(p.triangle, q.triangle);
        if (distance < closest.distance) closest = { distance, nodes: `${p.node} / ${q.node}` };
      }
    }
    if (closest.nodes) gaps.push(`${a.id} / ${b.id}: ${closest.distance.toFixed(3)} m (${closest.nodes})`);
    expect(closest.distance, `${a.id} and ${b.id} meet at ${closest.nodes}`).toBeGreaterThanOrEqual(clearance);
  }
  console.info('Nearest model meshes:\n' + gaps.join('\n'));
});
