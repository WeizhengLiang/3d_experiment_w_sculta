import { expect, it, vi } from 'vitest';
import { freshSave, saveGame } from '../../../src/core/save';
import { memoryStorage } from '../core/storage';
import { game } from './game';

it('discovers only available evidence, emits once, and restores a notebook from storage', async () => {
  const storage = memoryStorage();
  const { ctx, runtime, investigate } = game(storage);
  saveGame({ ...freshSave(), cluesFound: { beacon: ['rope'] } }, storage);
  const clickables = vi.spyOn(ctx.services.get('picking'), 'setClickable');
  // The scene registers the manifest's clickable models when it loads.
  const models = ['porch', 'door', 'keeper', 'bucket'];
  ctx.services.get('picking').setClickable(models);
  const found = vi.fn();
  const heard = vi.fn();
  ctx.events.on('clue:found', found);
  ctx.events.on('statement:heard', heard);
  const pick = (objectId: string) => ctx.events.emit({ type: 'pick:select', payload: { objectId } });
  await investigate();
  expect(clickables).toHaveBeenLastCalledWith(models);
  pick('door');
  pick('bucket');
  pick('unknown');
  runtime.findClue('missing');
  runtime.hear('locked');
  expect(found).not.toHaveBeenCalled();
  expect(heard).not.toHaveBeenCalled();
  pick('porch');
  runtime.hear('locked');
  runtime.hear('locked');
  pick('door');
  expect(clickables).toHaveBeenLastCalledWith(models);
  pick('door');
  expect(found.mock.calls.flat()).toEqual([
    { caseId: 'pump-house', clueId: 'salt' }, { caseId: 'pump-house', clueId: 'latch' },
  ]);
  expect(heard.mock.calls.flat()).toEqual([{ caseId: 'pump-house', statementId: 'locked' }]);
  expect(ctx.save.load().save.cluesFound.beacon).toEqual(['rope']);
  const restored = game(storage);
  await restored.investigate();
  expect(restored.runtime.view()).toEqual({
    caseId: 'pump-house', solved: false, clues: [{ id: 'latch', found: true }, { id: 'salt', found: true }],
    statements: [{ id: 'locked', characterId: 'keeper', unlocked: true, heard: true }],
    causes: [{ id: 'wind' }, { id: 'keeper' }],
  });
});

it('allows a retry and requires the cause and exact set of discovered, heard links', async () => {
  const { runtime, ctx, investigate, data, storage } = game();
  const [link] = data.answer.links;
  const wrongLink = { ...link, clueId: 'salt' };
  await investigate();
  runtime.findClue('salt');
  runtime.findClue('latch');
  ctx.state.goto('deduce');
  expect(runtime.submit('wind', [link])).toEqual({ correct: false, feedbackId: 'retry', wrongLinks: [link] });
  ctx.state.goto('investigate');
  runtime.hear('locked');
  ctx.state.goto('deduce');
  for (const [cause, links] of [
    ['keeper', [link]], ['wind', []], ['wind', [link, link]], ['wind', [link, wrongLink]],
  ] as const) {
    expect(runtime.submit(cause, [...links]).correct).toBe(false);
    expect(ctx.state.state).toBe('deduce');
    expect(ctx.save.load().save.casesSolved).toEqual([]);
  }
  expect(runtime.submit('wind', [link])).toEqual({ correct: true, feedbackId: 'correct', wrongLinks: [] });
  expect(ctx.save.load().save.casesSolved).toEqual(['pump-house']);
  const restored = game(storage);
  await restored.investigate();
  expect(restored.runtime.view().solved).toBe(true);
});
