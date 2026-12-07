import { expect, it, vi } from 'vitest';
import { Clock } from '../../../src/core/clock';
import { createTestHook } from '../../../src/core/debug';
import { EventBus } from '../../../src/core/events';
import { StateMachine } from '../../../src/core/state';

it('exposes real state and clock controls and tracks readiness for each screen', () => {
  const bus = new EventBus();
  const enter = vi.fn();
  const machine = new StateMachine(bus, { title: { enter } });
  const tick = vi.fn();
  const clock = new Clock(tick);
  const renderFrame = vi.fn();
  const { hook, frameDrawn } = createTestHook({ buildId: 'test-2', tier: 'webgl2', bus, machine, clock, renderFrame });
  expect(hook.buildId).toBe('test-2');
  expect(hook.tier).toBe('webgl2');
  expect(hook.ready()).toBe(false);
  frameDrawn();
  expect(hook.ready()).toBe(true);
  hook.goto('title', { seed: 1 });
  expect(enter).toHaveBeenCalledWith({ seed: 1 });
  expect(hook.state()).toBe('title');
  expect(hook.ready()).toBe(false);
  frameDrawn();
  expect(hook.ready()).toBe(true);
  expect(hook.events).toContainEqual({ type: 'state:change', payload: { from: 'boot', to: 'title' } });
  hook.pauseClock();
  clock.advance(1);
  hook.step(7);
  expect(tick).toHaveBeenCalledTimes(7);
  expect(renderFrame).toHaveBeenCalledTimes(1);
  expect(tick.mock.invocationCallOrder[6]).toBeLessThan(renderFrame.mock.invocationCallOrder[0]);
});

it('retains the most recent 200 events in order', () => {
  const bus = new EventBus();
  const machine = new StateMachine(bus);
  const { hook } = createTestHook({ buildId: 'test', tier: 'webgl2', bus, machine, clock: new Clock(), renderFrame() {} });
  for (let i = 0; i <= 200; i++) bus.emit({ type: 'case:start', payload: { caseId: String(i) } });
  expect(hook.events).toHaveLength(200);
  expect(hook.events[0]).toEqual({ type: 'case:start', payload: { caseId: '1' } });
  expect(hook.events[199]).toEqual({ type: 'case:start', payload: { caseId: '200' } });
});
