import { expect, it } from 'vitest';
import { loadCase } from '../../../src/case/lib/catalog';
import { solveCase } from '../../../src/case/solver';
import strings from '../../../content/strings/en.json';

it('requires the layer on the cart to distinguish the early fall from the peak gust', () => {
  const data = loadCase('caravan-stop');
  const errors = solveCase(data, strings);
  expect(errors).toEqual([]);
  expect(data.clues.length).toBeGreaterThanOrEqual(5);
  expect(data.clues.length).toBeLessThanOrEqual(7);
  expect(data.characters).toHaveLength(3);
  expect(data.causes.length).toBeGreaterThanOrEqual(4);
  expect(data.clues.find(clue => clue.id === 'bed-drift')).toMatchObject({ kind: 'layer', objectId: 'cart-bed-sand' });
  expect(data.answer.links).toContainEqual({ statementId: 'after-the-front', clueId: 'bed-drift' });
  expect(data.causes.find(c => c.id === 'peak-gust')?.ruledOutBy).toEqual(['bed-drift']);
  expect(data.causes.find(c => c.id === data.answer.causeId)?.supportedBy).toContain('bed-drift');
  console.info(`solveCase(${data.id}) = ${JSON.stringify(errors)}; unique cause = ${data.answer.causeId}`);
});
