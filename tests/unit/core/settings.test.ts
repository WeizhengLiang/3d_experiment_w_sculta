import { expect, it, vi } from 'vitest';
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

it('uses only the first browser language and preserves existing settings during migration', () => {
  vi.stubGlobal('navigator', { languages: ['fr', 'zh-CN'] });
  try {
    expect(defaultSettings().language).toBe('en');
    vi.stubGlobal('navigator', { languages: ['zh-HK', 'en'] });
    expect(defaultSettings().language).toBe('zh-Hans');
    const storage = memoryStorage();
    const old = { volumes: { master: 0.3, effects: 0, music: 1, voice: 0.2 }, textSize: 1.75,
      cameraShake: false, reducedMotion: true, flashLimit: false, qualityTierOverride: 'webgl2',
      keyBindings: { select: 'Space' } };
    storage.setItem('salt.settings', JSON.stringify(old));
    expect(loadSettings(storage)).toEqual({ ...old, language: 'zh-Hans' });
    expect(saveSettings({ ...loadSettings(storage), language: 'en' }, storage)).toBe(true);
    expect(loadSettings(storage)).toEqual({ ...old, language: 'en' });
  } finally {
    vi.unstubAllGlobals();
  }
});
