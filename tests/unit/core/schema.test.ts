import { expect, it } from 'vitest';
import { caseSchema } from '../../../src/case/schema';
import sample from '../../fixtures/pump-house.json';

it('loads the sample case', () => {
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
