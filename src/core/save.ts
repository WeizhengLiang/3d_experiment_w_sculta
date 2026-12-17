import { z } from 'zod';
import { loadSettings } from './settings';
import { uiStrings } from '../i18n';
import { gameStates } from './state';

const discoveries = z.record(z.string(), z.array(z.string()));
export const saveSchema = z.object({
  version: z.literal(1),
  casesSolved: z.array(z.string()),
  cluesFound: discoveries,
  statementsHeard: discoveries,
  currentState: z.enum(gameStates),
});
export type SaveData = z.infer<typeof saveSchema>;

export function freshSave(): SaveData {
  return { version: 1, casesSolved: [], cluesFound: {}, statementsHeard: {}, currentState: 'boot' };
}

const key = 'salt.save';
export function saveGame(save: SaveData, storage?: Pick<Storage, 'setItem'>): boolean {
  try {
    (storage ?? localStorage).setItem(key, JSON.stringify(saveSchema.parse(save)));
    return true;
  } catch {
    return false;
  }
}

type SaveNotice = 'saveUnavailable' | 'saveReset';
type LoadedSave = { save: SaveData; message?: string; messageId?: SaveNotice };
function withNotice(save: SaveData, messageId: SaveNotice, storage?: Pick<Storage, 'getItem'>): LoadedSave {
  return { save, messageId, message: uiStrings(loadSettings(storage).language)[messageId] };
}

export function loadSave(storage?: Pick<Storage, 'getItem' | 'setItem'>): LoadedSave {
  let raw: string | null;
  try {
    raw = (storage ?? localStorage).getItem(key);
  } catch {
    return withNotice(freshSave(), 'saveUnavailable', storage);
  }
  if (raw === null) return { save: freshSave() };
  try {
    return { save: saveSchema.parse(JSON.parse(raw)) };
  } catch {
    const save = freshSave();
    saveGame(save, storage);
    return withNotice(save, 'saveReset', storage);
  }
}

export const saveStore = { load: loadSave, save: saveGame };
export type SaveStore = typeof saveStore;
