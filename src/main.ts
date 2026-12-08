import { h, render } from 'preact';
import {
  BoxGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
  MathUtils, PerspectiveCamera, PlaneGeometry, Scene, Vector3, WebGPUCoordinateSystem, WebGPURenderer,
} from 'three/webgpu';
import { GameClock } from './core/clock';
import { createTestHook } from './core/debug';
import { EventBus } from './core/events';
import { saveStore } from './core/save';
import { settingsStore } from './core/settings';
import { StateMachine } from './core/state';
import { ServiceRegistry, SystemRunner, type GameContext, type GameSystem } from './core/system';
import { requestedTier, resolveTier } from './core/tier';

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const hud = document.getElementById('hud')!;
  const uiRoot = document.createElement('div');
  uiRoot.id = 'ui';
  hud.before(uiRoot);
  const bus = new EventBus();
  const clock = new GameClock(stepS => systems.fixedUpdate(stepS));
  const { message } = saveStore.load();
  const notices = message ? [message] : [];
  const machine = new StateMachine(bus, {
    caseIntro: {
      enter() {
        // Warm the case dependencies after the player leaves the title and hub.
        void Promise.all([import('@dimforge/rapier3d-deterministic-compat'), import('tone')]).catch(() => {
          showNotice('Case resources could not be loaded.');
        });
      },
    },
  });
  function drawHud() {
    render(h('div', null,
      ...notices.map(notice => h('p', { role: 'alert' }, notice)),
      h('footer', null,
        h('span', { id: 'state', 'aria-label': 'Current state' }, machine.state),
        h('span', { id: 'build' }, `build ${__BUILD_ID__}`),
      ),
    ), hud);
  }
  function showNotice(notice: string) {
    notices.push(notice);
    drawHud();
  }
  bus.on('state:change', drawHud);
  drawHud();

  const override = requestedTier(location.search, settingsStore.load().qualityTierOverride);
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: override === 'webgl2' });
  await renderer.init();
  const tier = resolveTier(override, renderer.coordinateSystem === WebGPUCoordinateSystem, matchMedia('(pointer: coarse)').matches);
  renderer.setPixelRatio(Math.min(devicePixelRatio, tier === 'webgpu-high' ? 2 : 1));
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  scene.background = new Color(0xe7d9c5);
  const ground = new Mesh(new PlaneGeometry(100, 100), new MeshStandardMaterial({ color: 0xddcbb0 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial({ color: 0xb76e4d, roughness: 1 }));
  box.position.y = 1;
  box.castShadow = true;
  scene.add(box);

  const key = new DirectionalLight(0xffe8c9, 2.5);
  key.position.set(-4, 7, 5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = 0.015;
  scene.add(key, new HemisphereLight(0xfff1da, 0xa38267, 1.3));

  const camera = new PerspectiveCamera();
  camera.position.set(7, 7, 10);
  const target = new Vector3(0, 0.8, 0);
  camera.lookAt(target);
  const titleDistance = camera.position.distanceTo(target);
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    camera.aspect = width / height;
    const halfHeight = Math.max(3, 3 / camera.aspect);
    camera.fov = MathUtils.radToDeg(2 * Math.atan(halfHeight / titleDistance));
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);

  const modules = import.meta.glob<GameSystem>(['./*/system.ts', '!./core/system.ts'], {
    eager: true, import: 'default',
  });
  const ctx: GameContext = {
    renderer, scene, camera, clock, events: bus, state: machine, settings: settingsStore,
    save: saveStore, tier, uiRoot, services: new ServiceRegistry(),
  };
  const systems = new SystemRunner(ctx, Object.values(modules));
  const ids = await systems.init((id, error) => {
    showNotice(`System ${id} failed to initialize: ${error instanceof Error ? error.message : String(error)}`);
  });
  console.info(`Systems: ${ids.join(', ')}`);

  let frameDrawn: (() => void) | undefined;
  function renderFrame(alpha: number) {
    systems.frame(alpha);
    renderer.render(scene, camera);
    frameDrawn?.();
  }
  if (import.meta.env.VITE_TEST_HOOKS === '1') {
    const debug = createTestHook({ buildId: __BUILD_ID__, tier, clock, bus, machine, renderFrame });
    window.__salt = debug.hook;
    frameDrawn = debug.frameDrawn;
  }
  await renderer.compileAsync(scene, camera);
  machine.goto('title');
  let previous: number | undefined;
  document.addEventListener('visibilitychange', () => { previous = undefined; });
  await renderer.setAnimationLoop(now => {
    const alpha = clock.advance(previous === undefined ? 0 : Math.max(0, now - previous) / 1000);
    previous = now;
    renderFrame(alpha);
  });
}

void boot().catch(error => {
  const hud = document.getElementById('hud')!;
  const detail = error instanceof Error ? error.message : String(error);
  render(h('p', { role: 'alert' }, `Unable to draw the test scene. ${detail}`), hud);
});
