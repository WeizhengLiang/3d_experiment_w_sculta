import { PerspectiveCamera, Scene } from 'three/webgpu';
import { expect, expectTypeOf, it, vi } from 'vitest';
import { Clock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, SystemRunner, type GameContext, type GameSystem } from '../../../src/core/system';
import sceneSystem from '../../../src/scene/system';

function context(): GameContext {
  const events = new EventBus();
  return {
    get renderer(): never { throw new Error('No GPU in unit tests'); },
    get uiRoot(): never { throw new Error('No DOM in unit tests'); },
    scene: new Scene(), camera: new PerspectiveCamera(), clock: new Clock(),
    events, state: new StateMachine(events), tier: 'webgl2',
    settings: settingsStore, save: saveStore,
    services: new ServiceRegistry(),
  };
}

it('provides a named service once and reports missing and duplicate names', () => {
  const services = new ServiceRegistry<{ example: number }>();
  expect(() => services.get('example')).toThrow(/example/);
  services.provide('example', 0);
  expect(() => services.provide('example', 1)).toThrow(/example/);
  expect(services.get('example')).toBe(0);
});

it('loads a diorama with its width and depth in metres', async () => {
  const ctx = context();
  await sceneSystem.init(ctx);
  const { sizeM } = await ctx.services.get('diorama').load('pump-house');
  expectTypeOf(sizeM).toEqualTypeOf<[number, number]>();
  expect(sizeM).toEqual([0, 0]);
});

it('awaits each init and dispatches fixed steps and frames in system order', async () => {
  const calls: string[] = [];
  const fake = (id: string, order: number): GameSystem => ({
    id, order,
    async init() {
      calls.push(`init ${id}`);
      await Promise.resolve();
      calls.push(`ready ${id}`);
    },
    fixedUpdate: (_ctx, stepS) => calls.push(`step ${id} ${stepS}`),
    frame: (_ctx, alpha) => calls.push(`frame ${id} ${alpha}`),
  });
  const runner = new SystemRunner(context(), [fake('second', 20), fake('first', 10)]);
  await runner.init((_id, error) => { throw error; });
  runner.fixedUpdate(1 / 60);
  runner.frame(0.5);
  expect(calls).toEqual([
    'init first', 'ready first', 'init second', 'ready second',
    `step first ${1 / 60}`, `step second ${1 / 60}`, 'frame first 0.5', 'frame second 0.5',
  ]);
});

it('reports a rejected init, skips its updates and still runs the following system', async () => {
  const error = new Error('bad init');
  const report = vi.fn();
  const frame = vi.fn();
  const failedStep = vi.fn();
  const runner = new SystemRunner(context(), [
    { id: 'broken', order: 1, init: async () => { throw error; }, fixedUpdate: failedStep },
    { id: 'working', order: 2, init() {}, frame },
  ]);
  await runner.init(report);
  runner.fixedUpdate(1 / 60);
  runner.frame(0);
  expect(report).toHaveBeenCalledWith('broken', error);
  expect(failedStep).not.toHaveBeenCalled();
  expect(frame).toHaveBeenCalledTimes(1);
});

it('boots all stream stubs and provides every contracted service', async () => {
  const stubs = import.meta.glob<GameSystem>(['../../../src/*/system.ts', '!../../../src/core/system.ts'], {
    eager: true, import: 'default',
  });
  const ctx = context();
  const runner = new SystemRunner(ctx, Object.values(stubs));
  expect(await runner.init((_id, error) => { throw error; })).toEqual([
    'input', 'case', 'physics', 'world', 'vfx', 'scene', 'look', 'audio', 'ui',
  ]);
  for (const name of ['picking', 'caseRuntime', 'collapse', 'wind', 'diorama', 'look', 'audio'] as const) {
    expect(ctx.services.get(name)).toBeDefined();
  }
});
