import type { EventBus } from './events';

export const gameStates = [
  'boot', 'title', 'hub', 'caseIntro', 'storm', 'investigate', 'deduce', 'caseResult', 'pause', 'credits',
] as const;
export type GameStateId = typeof gameStates[number];

const moves: Record<GameStateId, readonly GameStateId[]> = {
  boot: ['title'],
  title: ['hub'],
  hub: ['caseIntro', 'credits'],
  caseIntro: ['storm'],
  storm: ['investigate', 'pause'],
  investigate: ['deduce', 'pause'],
  deduce: ['investigate', 'caseResult', 'pause'],
  caseResult: ['hub'],
  pause: [], // Resume only the state that entered pause.
  credits: [],
};

type StateHooks = { enter?(args?: unknown): void; exit?(): void };

export class StateMachine {
  private current: GameStateId = 'boot';
  private resumeState?: GameStateId;

  constructor(
    private readonly bus: EventBus,
    private readonly hooks: Partial<Record<GameStateId, StateHooks>> = {},
  ) {
    hooks.boot?.enter?.();
  }

  get state() { return this.current; }

  goto(to: GameStateId, args?: unknown): boolean {
    const from = this.current;
    const allowed = from === 'pause' ? to === this.resumeState : moves[from].includes(to);
    if (!allowed) return false;

    this.hooks[from]?.exit?.();
    this.resumeState = to === 'pause' ? from : undefined;
    this.current = to;
    this.hooks[to]?.enter?.(args);
    this.bus.emit({ type: 'state:change', payload: { from, to } });
    return true;
  }
}
