import audio from '../../../src/audio/system';
import { createCaseSystem } from '../../../src/case/system';
import { GameClock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { loadSave, saveGame } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type GameContext } from '../../../src/core/system';
import input from '../../../src/input/system';
import physics from '../../../src/physics/system';
import look from '../../../src/render/system';
import scene from '../../../src/scene/system';
import { memoryStorage } from '../core/storage';
import { fairCase } from './fixtures';

export function game(storage = memoryStorage()) {
  const data = fairCase();
  data.storm.durationS = 4;
  const system = createCaseSystem(async id => {
    if (id !== data.id) throw new Error(`Unknown case "${id}".`);
    return data;
  });
  const events = new EventBus();
  const clock = new GameClock(step => system.fixedUpdate(ctx, step));
  const ctx: GameContext = {
    events, clock, state: new StateMachine(events), services: new ServiceRegistry(), tier: 'webgl2',
    save: { load: () => loadSave(storage), save: progress => saveGame(progress, storage) },
    settings: settingsStore,
    get renderer(): never { throw new Error('No renderer in this test'); },
    get scene(): never { throw new Error('No scene in this test'); },
    get camera(): never { throw new Error('No camera in this test'); },
    get uiRoot(): never { throw new Error('No UI in this test'); },
  };
  input.init(ctx);
  system.init(ctx);
  for (const stub of [physics, scene, look, audio]) stub.init(ctx);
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
