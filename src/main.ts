import { h, render } from 'preact';
import {
  BoxGeometry, Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial,
  OrthographicCamera, PlaneGeometry, Scene, WebGPUCoordinateSystem, WebGPURenderer,
} from 'three/webgpu';
import { Clock } from './core/clock';
import { createTestHook } from './core/debug';
import { EventBus } from './core/events';
import { loadSave } from './core/save';
import { loadSettings } from './core/settings';
import { StateMachine } from './core/state';
import { requestedTier, resolveTier } from './core/tier';

async function boot() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const hud = document.getElementById('hud')!;
  const bus = new EventBus();
  const clock = new Clock();
  let { message } = loadSave();
  const machine = new StateMachine(bus, {
    caseIntro: {
      enter() {
        // Warm the case dependencies after the player leaves the title and hub.
        void Promise.all([import('@dimforge/rapier3d-deterministic-compat'), import('tone')]).catch(() => {
          message = 'Case resources could not be loaded.';
          drawHud();
        });
      },
    },
  });
  function drawHud() {
    render(h('div', null,
      message && h('p', { role: 'alert' }, message),
      h('footer', null,
        h('span', { id: 'state', 'aria-label': 'Current state' }, machine.state),
        h('span', { id: 'build' }, `build ${__BUILD_ID__}`),
      ),
    ), hud);
  }
  bus.on('state:change', drawHud);
  drawHud();

  const override = requestedTier(location.search, loadSettings().qualityTierOverride);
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

  const camera = new OrthographicCamera(-4, 4, 3, -3, 0.1, 100);
  camera.position.set(7, 7, 10);
  camera.lookAt(0, 0.8, 0);
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    const aspect = width / height;
    camera.top = Math.max(3, 3 / aspect);
    camera.bottom = -camera.top;
    camera.right = camera.top * aspect;
    camera.left = -camera.right;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);

  let frameDrawn: (() => void) | undefined;
  if (import.meta.env.VITE_TEST_HOOKS === '1') {
    const debug = createTestHook({ buildId: __BUILD_ID__, tier, clock, bus, machine });
    window.__salt = debug.hook;
    frameDrawn = debug.frameDrawn;
  }
  await renderer.compileAsync(scene, camera);
  machine.goto('title');
  let previous: number | undefined;
  document.addEventListener('visibilitychange', () => { previous = undefined; });
  await renderer.setAnimationLoop(now => {
    if (previous !== undefined) clock.advance(Math.max(0, now - previous) / 1000);
    previous = now;
    renderer.render(scene, camera);
    frameDrawn?.();
  });
}

void boot().catch(error => {
  const hud = document.getElementById('hud')!;
  const detail = error instanceof Error ? error.message : String(error);
  render(h('p', { role: 'alert' }, `Unable to draw the test scene. ${detail}`), hud);
});
