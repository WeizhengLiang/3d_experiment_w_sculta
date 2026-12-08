import { expect, it } from 'vitest';
import { authoredCaseSchema } from '../../../src/case/lib/data';
import { solveCase } from '../../../src/case/solver';
import { fairCase, strings } from './fixtures';

it('proves the pump-house fixture fair, including a prerequisite later in the file', () => {
  expect(solveCase(authoredCaseSchema.parse(fairCase()), strings)).toEqual([]);
});

const broken = [
  {
    diagnostic: 'Unreachable clue "debris" (requires: debris).',
    change(data) { data.clues.push({ ...data.clues[0], id: 'debris', requires: ['debris'] }); },
  },
  {
    diagnostic: 'Answer link "locked" → "salt" is not a declared contradiction.',
    change(data) { data.answer.links[0].clueId = 'salt'; },
  },
  {
    diagnostic: 'Multiple consistent causes: wind, keeper.',
    change(data) { data.causes[1].ruledOutBy = []; },
  },
  {
    diagnostic: 'No consistent cause is supported by the reachable clues.',
    change(data) { data.causes[0].ruledOutBy = ['latch']; },
  },
] satisfies { diagnostic: string; change(data: ReturnType<typeof fairCase>): void }[];

for (const { diagnostic, change } of broken) {
  it(diagnostic, () => {
    const data = fairCase();
    change(data);
    expect(solveCase(data, strings)).toEqual([diagnostic]);
  });
}

it('rejects ambiguous entity ids and duplicate required links', () => {
  const data = fairCase();
  data.clues.push(data.clues[0]);
  data.answer.links.push(data.answer.links[0]);
  expect(solveCase(data, strings)).toEqual([
    'Duplicate clue id "latch".', 'Duplicate answer link "locked" → "latch".',
  ]);
});

it('reports every bad reference with its location in one pass', () => {
  const data = fairCase();
  data.answer = { causeId: 'absent', links: [{ clueId: 'a', statementId: 'b' }] };
  data.clues[0].requires = ['c', 'd'];
  Object.assign(data.statements[0], { characterId: 'e', unlockedBy: ['f'], contradictedBy: ['g'] });
  Object.assign(data.causes[0], { supportedBy: ['h'], ruledOutBy: ['i'] });
  const errors = solveCase(data, {});
  for (const [path, kind, id] of [
    ['answer.causeId', 'cause', 'absent'], ['answer.links[0].clueId', 'clue', 'a'],
    ['answer.links[0].statementId', 'statement', 'b'], ['clues[0].requires', 'clue', 'c'],
    ['clues[0].requires', 'clue', 'd'], ['statements[0].characterId', 'character', 'e'],
    ['statements[0].unlockedBy', 'clue', 'f'], ['statements[0].contradictedBy', 'clue', 'g'],
    ['causes[0].supportedBy', 'clue', 'h'], ['causes[0].ruledOutBy', 'clue', 'i'],
  ]) expect(errors).toContain(`${path}: unknown ${kind} id "${id}".`);
  for (const id of Object.keys(strings)) {
    expect(errors.some(message => message.includes(`unknown text id "${id}"`))).toBe(true);
  }
  expect(errors).toContain('Unreachable statement "locked" (unlockedBy: f).');
});

it('checks that the sole consistent cause is the answer and needs positive evidence', () => {
  const data = fairCase();
  data.causes[0].supportedBy = [];
  data.causes[1].ruledOutBy = [];
  expect(solveCase(data, strings)).toEqual(['Consistent cause "keeper" differs from answer "wind".']);
});

it('reports both members of a clue cycle and the testimony they block', () => {
  const data = fairCase();
  data.clues[1].requires = ['latch'];
  const errors = solveCase(data, strings);
  expect(errors).toContain('Unreachable clue "salt" (requires: latch).');
  expect(errors).toContain('Unreachable clue "latch" (requires: salt).');
  expect(errors).toContain('Unreachable statement "locked" (unlockedBy: salt).');
});

it('proves every authored case file fair against the English catalog', () => {
  const cases = import.meta.glob<unknown>('/content/cases/**/*.json', { eager: true, import: 'default' });
  const catalogs = import.meta.glob<Record<string, string>>('/content/strings/en.json', { eager: true, import: 'default' });
  for (const [path, raw] of Object.entries(cases)) {
    expect(solveCase(authoredCaseSchema.parse(raw), catalogs['/content/strings/en.json'] ?? {}), path).toEqual([]);
  }
});
