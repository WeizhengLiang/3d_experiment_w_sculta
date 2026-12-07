import { z } from 'zod';
import { qualityTiers } from './tier';

const level = z.number().min(0).max(1);
export const settingsSchema = z.object({
  volumes: z.object({ master: level, music: level, effects: level, voice: level }),
  textSize: z.number().positive(),
  reducedMotion: z.boolean(),
  flashLimit: z.boolean(),
  cameraShake: z.boolean(),
  qualityTierOverride: z.enum(qualityTiers).nullable(),
  keyBindings: z.record(z.string().min(1), z.string().min(1)),
});
export type Settings = z.infer<typeof settingsSchema>;

export function defaultSettings(): Settings {
  return {
    volumes: { master: 1, music: 1, effects: 1, voice: 1 },
    textSize: 1, reducedMotion: false, flashLimit: true, cameraShake: true,
    qualityTierOverride: null, keyBindings: {},
  };
}

const key = 'salt.settings';
export function loadSettings(storage?: Pick<Storage, 'getItem'>): Settings {
  try {
    const raw = (storage ?? localStorage).getItem(key);
    if (raw !== null) return settingsSchema.parse(JSON.parse(raw));
  } catch {
    // Settings are optional on browsers with restricted or full storage.
  }
  return defaultSettings();
}

export function saveSettings(settings: Settings, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    (storage ?? localStorage).setItem(key, JSON.stringify(settingsSchema.parse(settings)));
    return true;
  } catch {
    return false;
  }
}

export const settingsStore = { load: loadSettings, save: saveSettings };
export type SettingsStore = typeof settingsStore;
