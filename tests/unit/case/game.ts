import { Scene } from 'three/webgpu';
import { createCaseSystem } from '../../../src/case/system';
import { GameClock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { loadSave, saveGame } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type GameContext, type GameSystem } from '../../../src/core/system';
import { memoryStorage } from '../core/storage';
import { fairCase } from './fixtures';

export function game(storage = memoryStorage(), effects?: GameSystem) {
  const data = fairCase();
  data.storm.durationS = 4;
  const system = createCaseSystem(async id => {
    if (id !== data.id) throw new Error(`Unknown case "${id}".`);
    return data;
  });
  const events = new EventBus();
  const clock = new GameClock(step => {
    system.fixedUpdate(ctx, step);
    effects?.fixedUpdate?.(ctx, step);
  });
  const ctx: GameContext = {
    events, clock, state: new StateMachine(events), services: new ServiceRegistry(), tier: 'webgl2',
    save: { load: () => loadSave(storage), save: progress => saveGame(progress, storage) },
    settings: settingsStore,
    get renderer(): never { throw new Error('No renderer in this test'); },
    scene: new Scene(),
    get camera(): never { throw new Error('No camera in this test'); },
    get uiRoot(): never { throw new Error('No UI in this test'); },
  };
  ctx.services.provide('picking', { setClickable() {}, focus() {} });
  system.init(ctx);
  ctx.services.provide('collapse', { async prepare() {}, async play() {}, skip() {} });
  ctx.services.provide('diorama', {
    async load(id) {
      return {
        id, sizeM: [8, 6], models: [], light: 'calm',
        camera: { target: [2, 1, 3], distance: 10, pitchDeg: 45, yawDeg: 0, orbitLimitDeg: 90, zoom: [1, 2] },
      };
    },
    current: () => null,
    object: () => undefined,
  });
  ctx.services.provide('look', {
    setLight() {},
    setFocus() {},
    material() { throw new Error('No materials in this test'); },
  });
  ctx.services.provide('audio', { async unlock() {}, setStormIntensity() {}, ui() {}, voice() {} });
  ctx.state.goto('title');
  ctx.state.goto('hub');
  const runtime = ctx.services.get('caseRuntime');
  async function investigate() {
    await runtime.start(data.id);
    const arrived = new Promise<void>(resolve => {
      const off = events.on('state:change', ({ to }) => {
        if (to === 'investigate') { off(); resolve(); }
      });
    });
    clock.step(240);
    await arrived;
  }
  return { ctx, system, runtime, investigate, storage, data };
}
