import type { GameStateId } from './state';
import type { Settings } from './settings';

export type Vec3 = [number, number, number];
export type GameEvents = {
  'state:change': { from: GameStateId; to: GameStateId };
  'case:start': { caseId: string };
  'storm:phase': { caseId: string; phase: 'calm' | 'build' | 'peak' | 'settle' | 'after'; intensity: number };
  'break': { objectId: string; kind: 'snap' | 'cut'; at: Vec3 };
  'impact': { objectId: string; at: Vec3; speed: number; material: 'clay' | 'wood' | 'metal' | 'salt' | 'cloth' };
  'clue:found': { caseId: string; clueId: string };
  'statement:heard': { caseId: string; statementId: string };
  'deduction:submit': { caseId: string; causeId: string; links: { statementId: string; clueId: string }[] };
  'deduction:result': { caseId: string; correct: boolean; feedbackId: string };
  'settings:change': { settings: Settings };
};

type EventName = keyof GameEvents;
type EventsByName = { [K in EventName]: { type: K; payload: GameEvents[K] } };
export type GameEvent = EventsByName[EventName];

function hasType<K extends EventName>(event: GameEvent, type: K): event is EventsByName[K] {
  return event.type === type;
}

export class EventBus {
  private readonly listeners = new Set<(event: GameEvent) => void>();

  on<K extends EventName>(type: K, listener: (payload: GameEvents[K]) => void) {
    return this.onAny(event => {
      if (hasType(event, type)) listener(event.payload);
    });
  }

  onAny(listener: (event: GameEvent) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: GameEvent) {
    for (const listener of this.listeners) listener(event);
  }
}
