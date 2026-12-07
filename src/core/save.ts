import { z } from 'zod';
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

export function loadSave(storage?: Pick<Storage, 'getItem' | 'setItem'>): { save: SaveData; message?: string } {
  let raw: string | null;
  try {
    raw = (storage ?? localStorage).getItem(key);
  } catch {
    return { save: freshSave(), message: 'Saved progress is unavailable.' };
  }
  if (raw === null) return { save: freshSave() };
  try {
    return { save: saveSchema.parse(JSON.parse(raw)) };
  } catch {
    const save = freshSave();
    saveGame(save, storage);
    return { save, message: 'Saved progress was reset because it was damaged or used a different version.' };
  }
}

export const saveStore = { load: loadSave, save: saveGame };
export type SaveStore = typeof saveStore;
