import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { freshSave, loadSave, saveGame, type SaveData } from '../../../src/core/save';
import { memoryStorage } from './storage';

// Without saved settings, notices use the browser language. Node reports the host
// locale there, so pin English for the English assertions.
beforeEach(() => { vi.stubGlobal('navigator', { languages: ['en-US'] }); });
afterEach(() => { vi.unstubAllGlobals(); });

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

it('reports a damaged save in the language saved in the same storage', () => {
  const storage = memoryStorage();
  storage.setItem('salt.settings', JSON.stringify({ language: 'zh-Hans', volumes: { master: 1, music: 1, effects: 1, voice: 1 },
    textSize: 1, reducedMotion: false, flashLimit: true, cameraShake: true, qualityTierOverride: null, keyBindings: {} }));
  storage.setItem('salt.save', '{');
  expect(loadSave(storage).message).toBe('存档已损坏或版本不兼容，游戏进度已重置。');
});
