import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../../src/core/events';
import { StateMachine, type GameStateId } from '../../../src/core/state';

function follow(machine: StateMachine, ...path: GameStateId[]) {
  for (const state of path) {
    expect(machine.goto(state)).toBe(true);
    expect(machine.state).toBe(state);
  }
}

describe('state machine', () => {
  it('boots, plays a case, returns to the hub and reaches credits', () => {
    const machine = new StateMachine(new EventBus());
    expect(machine.state).toBe('boot');
    follow(machine, 'title', 'hub', 'caseIntro', 'storm', 'investigate',
      'deduce', 'investigate', 'deduce', 'caseResult', 'hub', 'credits');
    expect(machine.goto('caseIntro')).toBe(false);
    expect(machine.goto('ending')).toBe(false);
  });

  it('plays the ending after a case result, then rolls the credits and returns to the hub', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title', 'hub', 'caseIntro', 'storm', 'investigate', 'deduce', 'caseResult', 'ending');
    for (const wrong of ['hub', 'caseResult', 'caseIntro'] as const) expect(machine.goto(wrong)).toBe(false);
    follow(machine, 'credits', 'hub', 'caseIntro');
  });

  it('holds the ending in pause and resumes only the ending', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title', 'hub', 'caseIntro', 'storm', 'investigate', 'deduce', 'caseResult', 'ending', 'pause');
    for (const wrong of ['credits', 'hub', 'investigate', 'caseResult'] as const) expect(machine.goto(wrong)).toBe(false);
    follow(machine, 'ending', 'credits');
    expect(machine.goto('pause')).toBe(false);
  });

  it('continues a saved ending from the hub, without opening a case', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title');
    expect(machine.goto('ending')).toBe(false);
    follow(machine, 'hub', 'ending', 'pause', 'ending', 'credits', 'hub');
  });

  it('reaches the ending from an open case only through its result', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title', 'hub', 'caseIntro');
    expect(machine.goto('ending')).toBe(false);
    follow(machine, 'storm', 'investigate');
    expect(machine.goto('ending')).toBe(false);
    follow(machine, 'deduce');
    expect(machine.goto('ending')).toBe(false);
  });

  it('returns to the hub from a case that failed to open', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title', 'hub', 'caseIntro', 'hub', 'caseIntro', 'storm');
    expect(machine.goto('hub')).toBe(false);
  });

  it('pauses and resumes only the interrupted state', () => {
    const machine = new StateMachine(new EventBus());
    follow(machine, 'title', 'hub', 'caseIntro');
    for (const state of ['storm', 'investigate', 'deduce'] as const) {
      follow(machine, state, 'pause');
      for (const wrong of ['storm', 'investigate', 'deduce', 'hub'] as const) {
        if (wrong !== state) expect(machine.goto(wrong)).toBe(false);
      }
      follow(machine, state);
    }
  });

  it('preserves the running storm across pause and resume', () => {
    const calls: string[] = [];
    const machine = new StateMachine(new EventBus(), {
      storm: {
        enter: () => calls.push('start storm'),
        pause: () => calls.push('pause storm'),
        resume: () => calls.push('resume storm'),
        exit: () => calls.push('stop storm'),
      },
      pause: {
        enter: () => calls.push('open pause menu'),
        exit: () => calls.push('close pause menu'),
      },
    });
    follow(machine, 'title', 'hub', 'caseIntro', 'storm', 'pause', 'storm', 'investigate');
    expect(calls).toEqual([
      'start storm', 'pause storm', 'open pause menu', 'close pause menu', 'resume storm', 'stop storm',
    ]);
  });

  it('finishes the current move before running a goto from an enter hook', () => {
    const bus = new EventBus();
    const changes: string[] = [];
    bus.on('state:change', ({ from, to }) => changes.push(`${from} -> ${to} (${machine.state})`));
    const machine = new StateMachine(bus, {
      title: { enter: () => machine.goto('hub', 'queued') },
      hub: { enter: args => changes.push(String(args)) },
    });
    expect(machine.goto('title')).toBe(true);
    expect(machine.state).toBe('hub');
    expect(changes).toEqual(['boot -> title (title)', 'queued', 'title -> hub (hub)']);
  });

  it('runs exit and enter once and emits a change only on a legal move', () => {
    const bus = new EventBus();
    const exit = vi.fn();
    const enter = vi.fn();
    const changes = vi.fn();
    bus.on('state:change', changes);
    const machine = new StateMachine(bus, { boot: { exit }, title: { enter } });
    expect(machine.goto('hub')).toBe(false);
    expect(machine.goto('boot')).toBe(false);
    follow(machine, 'title');
    expect(machine.goto('pause')).toBe(false);
    expect(machine.state).toBe('title');
    expect(exit).toHaveBeenCalledTimes(1);
    expect(enter).toHaveBeenCalledTimes(1);
    expect(exit.mock.invocationCallOrder[0]).toBeLessThan(enter.mock.invocationCallOrder[0]);
    expect(changes.mock.calls).toEqual([[{ from: 'boot', to: 'title' }]]);
  });
});
