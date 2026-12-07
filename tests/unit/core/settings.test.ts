import { expect, it } from 'vitest';
import { defaultSettings, loadSettings, saveSettings, settingsSchema } from '../../../src/core/settings';
import { memoryStorage } from './storage';

it('round-trips all settings and rejects an out-of-range volume', () => {
  const storage = memoryStorage();
  const settings = settingsSchema.parse({
    volumes: { master: 0.4, music: 0, effects: 0.8, voice: 1 },
    textSize: 1.5, reducedMotion: true, flashLimit: true, cameraShake: false,
    qualityTierOverride: 'webgpu-low', keyBindings: { next: 'ArrowRight' },
  });
  expect(saveSettings(settings, storage)).toBe(true);
  expect(loadSettings(storage)).toEqual(settings);
  expect(settingsSchema.safeParse({ ...settings, volumes: { ...settings.volumes, music: 2 } }).success).toBe(false);
});

it('supplies usable defaults for missing or unreadable data', () => {
  expect(loadSettings(memoryStorage())).toEqual(defaultSettings());
  expect(loadSettings({ getItem: () => '{' })).toEqual(defaultSettings());
});
