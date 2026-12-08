import { expect, it } from 'vitest';
import { record } from '../../../tools/fracture/record.js';

const box = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].flatMap(z => [x * 0.4, y * 0.08, z * 0.5])));
function falling(name: string, x: number) {
  return { objectId: name, breakFrame: 0, material: 'metal', kind: 'cut', pieces: [{
    id: name + '-01', pose: [x, 3, 0, 0, 0, 0, 1], hulls: [box], halfExtents: [0.4, 0.08, 0.5], innerFaces: [],
  }] };
}

it('gives geometrically identical recordings when group and piece IDs change', async () => {
  const bake = (name: string, beam: string) => record({ frameCount: 100, solids: [],
    wind: { seed: 'pump-house', direction: [1, 0, 0], intensity: 1, startFrame: 0, endFrame: 70 },
    breaks: [falling(name, 0), falling(beam, 4)] });
  const named = await bake('roof', 'mainBeam'), renamed = await bake('panel', 'timber');
  expect(renamed.breaks.map(g => g.pieces[0].frames)).toEqual(named.breaks.map(g => g.pieces[0].frames));
});
