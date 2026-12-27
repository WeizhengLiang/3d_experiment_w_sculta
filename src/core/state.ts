import type { EventBus } from './events';

export const gameStates = [
  'boot', 'title', 'hub', 'caseIntro', 'storm', 'investigate', 'deduce', 'caseResult', 'pause', 'ending', 'credits',
] as const;
export type GameStateId = typeof gameStates[number];

const moves: Record<GameStateId, readonly GameStateId[]> = {
  boot: ['title'],
  title: ['hub'],
  hub: ['caseIntro', 'ending', 'credits'], // A saved game can continue at the ending or the credits.
  caseIntro: ['storm', 'hub'], // A case that fails to open returns to the hub.
  storm: ['investigate', 'pause'],
  investigate: ['deduce', 'pause'],
  deduce: ['investigate', 'caseResult', 'pause'],
  caseResult: ['hub', 'ending'], // The final case's result leads to the ending.
  pause: [], // Resume only the state that entered pause.
  // Replays each true cause, then rolls the credits. Settings holds the replay in pause.
  ending: ['credits', 'pause'],
  credits: ['hub'],
};

type StateHooks = {
  enter?(args?: unknown): void;
  exit?(): void;
  pause?(): void;
  resume?(): void;
};
type Move = { from: GameStateId; to: GameStateId; args?: unknown };

export class StateMachine {
  private current: GameStateId = 'boot';
  private resumeState?: GameStateId;
  private readonly pending: Move[] = [];

  constructor(
    private readonly bus: EventBus,
    private readonly hooks: Partial<Record<GameStateId, StateHooks>> = {},
  ) {
    hooks.boot?.enter?.();
  }

  get state() { return this.current; }

  goto(to: GameStateId, args?: unknown): boolean {
    // A hook can request another move while the current one is still notifying listeners.
    const last = this.pending.at(-1);
    const from = last?.to ?? this.current;
    const allowed = from === 'pause' ? to === (last?.from ?? this.resumeState) : moves[from].includes(to);
    if (!allowed) return false;

    this.pending.push({ from, to, args });
    if (!last) {
      try {
        for (const move of this.pending) this.apply(move);
      } finally {
        this.pending.length = 0;
      }
    }
    return true;
  }

  private apply({ from, to, args }: Move) {
    if (to === 'pause') this.hooks[from]?.pause?.();
    else this.hooks[from]?.exit?.();
    this.resumeState = to === 'pause' ? from : undefined;
    this.current = to;
    if (from === 'pause') this.hooks[to]?.resume?.();
    else this.hooks[to]?.enter?.(args);
    this.bus.emit({ type: 'state:change', payload: { from, to } });
  }
}
