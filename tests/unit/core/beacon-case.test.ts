import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { expect, it } from 'vitest';
import raw from '../../../content/cases/case3.json';
import manifest from '../../../content/dioramas/beacon-tower.json';
import hub from '../../../content/dioramas/hub.json';
import en from '../../../content/strings/en.json';
import zh from '../../../content/strings/zh-Hans.json';
import models from '../../../public/assets/manifest.json';
import { authoredCaseSchema } from '../../../src/case/lib/data';
import { solveCase } from '../../../src/case/solver';
import { collapseTrackSchema } from '../../../src/physics/track';
import { dioramaSchema } from '../../../src/scene/manifest';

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

it('needs one clue from each earlier case, and each matches what that case recorded', () => {
  const links = data.answer.links.map(link => link.clueId);
  // Case 1: the rusted keeper bolt snapped. Case 2: the cart bearing came apart on flat cuts.
  expect(links).toContain('pump-bolt');
  expect(english[clue('pump-bolt').textId]).toContain('pump house');
  expect(group(1, 'keeperBolt-03')).toMatchObject({ objectId: 'keeperBolt', kind: 'snap' });
  expect(links).toContain('old-axle');
  expect(english[clue('old-axle').textId]).toContain('caravan stop');
  expect(group(2, 'cart-axle')).toMatchObject({ objectId: 'cart-bearing', kind: 'cut' });
  expect(data.causes.find(c => c.id === 'rust')?.ruledOutBy).toEqual(['pump-bolt']);
  expect(data.causes.find(c => c.id === 'bad-luck')?.ruledOutBy).toContain('old-axle');
  expect(data.causes.find(c => c.id === data.answer.causeId)?.supportedBy).toContain('old-axle');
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
