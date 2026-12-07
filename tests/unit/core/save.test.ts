import { expect, it } from 'vitest';
import { freshSave, loadSave, saveGame, type SaveData } from '../../../src/core/save';
import { memoryStorage } from './storage';

it('round-trips progress, including discoveries from different cases', () => {
  const storage = memoryStorage();
  expect(loadSave(storage)).toEqual({ save: freshSave() });
  const save: SaveData = {
    ...freshSave(), currentState: 'hub', casesSolved: ['pump'],
    cluesFound: { pump: ['latch'], flats: ['track'] }, statementsHeard: { pump: ['locked'] },
  };
  expect(saveGame(save, storage)).toBe(true);
  expect(loadSave(storage)).toEqual({ save });
});

it.each(['{', 'null', '{"version":0}', '{"version":1,"currentState":"imaginary"}'])(
  'resets invalid progress (%s) once with a message', value => {
    const storage = memoryStorage();
    saveGame(freshSave(), { setItem: key => storage.setItem(key, value) });
    const reset = loadSave(storage);
    expect(reset.save).toEqual(freshSave());
    expect(reset.message).toMatch(/reset/i);
    expect(loadSave(storage)).toEqual({ save: freshSave() });
  },
);

it('allows play when browser storage denies access', () => {
  const denied = () => { throw new Error('Storage denied'); };
  const storage = { getItem: denied, setItem: denied };
  expect(loadSave(storage).save).toEqual(freshSave());
  expect(loadSave(storage).message).toBeTruthy();
  expect(saveGame(freshSave(), storage)).toBe(false);
});
