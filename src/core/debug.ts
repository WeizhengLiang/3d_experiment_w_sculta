import type { Clock } from './clock';
import type { EventBus, GameEvent } from './events';
import type { GameStateId, StateMachine } from './state';
import type { QualityTier } from './tier';

interface HookContext {
  buildId: string;
  tier: QualityTier;
  clock: Clock;
  machine: StateMachine;
  bus: EventBus;
  renderFrame(alpha: number): void;
}

export function createTestHook({ buildId, tier, clock, machine, bus, renderFrame }: HookContext) {
  let ready = false;
  const events: GameEvent[] = [];
  bus.onAny(event => {
    if (event.type === 'state:change') ready = false;
    if (events.length === 200) events.shift();
    events.push(event);
  });
  const hook = {
    buildId, tier, events,
    state: () => machine.state,
    goto: (state: GameStateId, args?: unknown) => machine.goto(state, args),
    pauseClock: () => clock.pause(),
    gameTime: () => clock.elapsedSeconds,
    step(frames: number) {
      clock.step(frames);
      renderFrame(clock.alpha);
    },
    ready: () => ready,
  };
  return { hook, frameDrawn: () => { ready = true; } };
}

export type TestHook = ReturnType<typeof createTestHook>['hook'];
