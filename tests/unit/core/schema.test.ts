import { expect, it } from 'vitest';
import { caseSchema } from '../../../src/case/schema';
import pumpHouse from '../../fixtures/pump-house.json';

const figure = {
  modelUrl: './assets/keeper.glb', color: '#ba7744', voice: { pitch: 1, timbre: 'round' }, idle: 'sway',
};
const sample = { ...pumpHouse, characters: pumpHouse.characters.map(character => ({ ...character, figure })) };

it.each([
  pumpHouse.characters[0].figure,
  { ...figure, color: 'ochre' },
  { ...figure, voice: { pitch: 0.49, timbre: 'round' } },
  { ...figure, voice: { pitch: 2.01, timbre: 'round' } },
  { ...figure, voice: { pitch: 1, timbre: 'loud' } },
  { ...figure, idle: 'wave' },
])('rejects an invalid villager figure %j', invalid => {
  const character = { ...sample.characters[0], figure: invalid };
  expect(caseSchema.safeParse({ ...sample, characters: [character] }).success).toBe(false);
});

it('loads the pump-house case with a typed villager figure', () => {
  expect(caseSchema.parse(sample)).toEqual(sample);
});

it('explains the location and allowed values of a broken clue kind', () => {
  const broken = structuredClone(sample);
  broken.clues[0].kind = 'missing';
  const result = caseSchema.safeParse(broken);
  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues[0].path).toEqual(['clues', 0, 'kind']);
    expect(result.error.issues[0].message).toContain('break');
  }
});
