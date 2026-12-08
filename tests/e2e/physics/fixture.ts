import { Mesh, PerspectiveCamera, Quaternion, Scene, Vector3, WebGPURenderer } from 'three/webgpu';
import audio from '../../../src/audio/system';
import { caseSchema } from '../../../src/case/schema';
import { createCaseSystem } from '../../../src/case/system';
import { GameClock } from '../../../src/core/clock';
import { createTestHook } from '../../../src/core/debug';
import { EventBus } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, SystemRunner, type GameContext } from '../../../src/core/system';
import input from '../../../src/input/system';
import physics from '../../../src/physics/system';
import look from '../../../src/render/system';
import diorama from '../../../src/scene/system';
import vfx from '../../../src/vfx/system';
import world from '../../../src/world/system';
import pumpHouse from '../../fixtures/pump-house.json';

declare global {
  interface Window {
    observeCollapseObjects(ids: string[]): void;
    drawnCollapseObjects(): { id: string; pose: number[] }[];
  }
}

const canvas = document.querySelector('canvas')!;
const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: true });
await renderer.init();
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
const camera = new PerspectiveCamera(30, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
const scene = new Scene();
const bus = new EventBus();
const machine = new StateMachine(bus);
const clock = new GameClock(seconds => runner.fixedUpdate(seconds));
const ctx: GameContext = {
  renderer, scene, camera, events: bus, clock, state: machine, tier: 'webgl2', services: new ServiceRegistry(),
  settings: settingsStore, save: saveStore, uiRoot: document.querySelector('aside')!,
};
const data = caseSchema.parse({ ...pumpHouse, storm: { ...pumpHouse.storm, trackUrl: '/assets/tracks/case1.json' } });
const runner = new SystemRunner(ctx, [input, createCaseSystem(async () => data), physics, world, vfx, diorama, look, audio]);
await runner.init((_id, error) => { throw error; });

machine.goto('title');
machine.goto('hub');
await ctx.services.get('caseRuntime').start(data.id);
const drawn = new Set<string>();
const service = ctx.services.get('diorama');
window.observeCollapseObjects = ids => {
  for (const id of ids) {
    const root = service.object(id);
    if (!root) throw new Error('Missing collapse object: ' + id);
    root.traverse(node => {
      if (node instanceof Mesh) node.onAfterRender = (_renderer, _scene, view) => {
        if (view === camera) drawn.add(id);
      };
    });
  }
};
window.drawnCollapseObjects = () => [...drawn].sort().map(id => {
  const root = service.object(id)!;
  const position = root.getWorldPosition(new Vector3());
  const rotation = root.getWorldQuaternion(new Quaternion());
  return { id, pose: [...position.toArray(), ...rotation.toArray()] };
});
const debug = createTestHook({
  buildId: 'case1', tier: ctx.tier, clock, machine, bus,
  renderFrame(alpha) {
    drawn.clear();
    runner.frame(alpha);
    renderer.render(scene, camera);
    debug.frameDrawn();
  },
});
window.__salt = debug.hook;
debug.hook.pauseClock();
debug.hook.step(0);
