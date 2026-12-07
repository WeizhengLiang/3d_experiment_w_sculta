import type { GameStateId } from './state';
import type { Settings } from './settings';
import type { MaterialKind } from './system';
import type { Link } from '../case/schema';

export type Vec3 = [number, number, number];
export type GameEvents = {
  'state:change': { from: GameStateId; to: GameStateId };
  'case:start': { caseId: string };
  'storm:phase': { caseId: string; phase: 'calm' | 'build' | 'peak' | 'settle' | 'after'; intensity: number };
  'break': { objectId: string; kind: 'snap' | 'cut'; at: Vec3 };
  'impact': { objectId: string; at: Vec3; speed: number; material: MaterialKind };
  'clue:found': { caseId: string; clueId: string };
  'statement:heard': { caseId: string; statementId: string };
  'deduction:submit': { caseId: string; causeId: string; links: Link[] };
  'deduction:result': { caseId: string; correct: boolean; feedbackId: string };
  'settings:change': { settings: Settings };
  'pick:hover': { objectId: string | null };
  'pick:select': { objectId: string };
  'ui:panel': { panel: 'notebook' | 'board' | 'dialogue' | 'settings' | 'pause' | null };
};

type EventOf<E, K extends keyof E = keyof E> = { [P in K]: { type: P; payload: E[P] } }[K];
export type GameEvent = EventOf<GameEvents>;

function hasType<E, K extends keyof E>(event: EventOf<E>, type: K): event is EventOf<E, K> {
  return event.type === type;
}

export class EventBus<E = GameEvents> {
  private readonly listeners = new Set<(event: EventOf<E>) => void>();

  on<K extends keyof E>(type: K, listener: (payload: E[K]) => void) {
    return this.onAny(event => {
      if (hasType(event, type)) listener(event.payload);
    });
  }

  onAny(listener: (event: EventOf<E>) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: EventOf<E>) {
    for (const listener of this.listeners) listener(event);
  }
}
