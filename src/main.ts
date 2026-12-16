import { h, render } from 'preact';
import {
  DirectionalLight, HemisphereLight, MathUtils, Mesh, type Object3D, PerspectiveCamera, Scene,
  Vector3, WebGPUCoordinateSystem, WebGPURenderer,
} from 'three/webgpu';
import { GameClock } from './core/clock';
import { createTestHook } from './core/debug';
import { clearCrashNote, FrameWatchdog, installErrorReporter, takeCrashNote } from './core/errors';
import { EventBus } from './core/events';
import { saveStore } from './core/save';
import { settingsStore } from './core/settings';
import { StateMachine, type GameStateId } from './core/state';
import { ServiceRegistry, SystemRunner, type GameContext, type GameSystem, type Services } from './core/system';
import { requestedTier, resolveTier } from './core/tier';
import { loadingScreen } from './ui/system';
import titlePoster from './ui/loading/title-poster.avif';

let currentState: GameStateId = 'boot';
const report = installErrorReporter(__BUILD_ID__, () => currentState, import.meta.env.VITE_ERROR_DSN);

// Three retains per-object draw data even after a mesh's geometry is disposed.
// Release ordinary mesh bindings when a diorama or a fracture subtree leaves the scene.
// Instanced meshes own additional buffers and their creating systems dispose them.
function trackSceneMeshes(scene: Scene) {
  function added({ child }: { child: Object3D }) {
    child.traverse(node => {
      node.addEventListener('childadded', added);
      node.addEventListener('childremoved', removed);
    });
  }
  function removed({ child }: { child: Object3D }) {
    child.traverse(node => {
      node.removeEventListener('childadded', added);
      node.removeEventListener('childremoved', removed);
      if (node instanceof Mesh && node.dispose === Mesh.prototype.dispose) node.dispose();
    });
  }
  added({ child: scene });
}

async function boot() {
  // The look suite imports this module with its own query to measure a fixed material sample.
  const lookFixture = import.meta.env.DEV && import.meta.env.VITE_TEST_HOOKS === '1' &&
    new URL(import.meta.url).searchParams.has('look-test');
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  canvas.setAttribute('aria-label', 'Salt works diorama');
  // A lost context leaves a dead canvas, so later state changes keep the crash note.
  let contextLost = false;
  canvas.addEventListener('webglcontextlost', () => {
    contextLost = true;
    report('contextlost', new Error('WebGL context lost'));
  });
  canvas.addEventListener('webglcontextrestored', () => { contextLost = false; });
  // A still of the same camera frame covers the first paint and slow model transfers.
  if (!lookFixture) canvas.style.background = `center / cover url("${titlePoster}")`;
  const hud = document.getElementById('hud')!;
  const uiRoot = document.createElement('div');
  uiRoot.id = 'ui';
  hud.before(uiRoot);
  const bus = new EventBus();
  const clock = new GameClock(stepS => systems.fixedUpdate(stepS));
  const { save, message } = saveStore.load();
  const canContinue = save.currentState !== 'boot' || save.casesSolved.length > 0 ||
    Object.keys(save.cluesFound).length > 0 || Object.keys(save.statementsHeard).length > 0;
  const previousCrash = takeCrashNote();
  const notices = message ? [message] : [];
  const machine = new StateMachine(bus);
  function drawHud() {
    render(h('div', null,
      previousCrash && machine.state === 'title' && h('p', { role: 'alert' },
        canContinue
          ? 'The game stopped unexpectedly. Choose Continue to resume from your last save.'
          : 'The game stopped unexpectedly before progress was saved. Choose Start to play.'),
      ...notices.map(notice => h('p', { role: 'alert' }, notice)),
      h('footer', null,
        import.meta.env.VITE_TEST_HOOKS === '1' &&
          h('span', { id: 'state', 'aria-label': 'Current state' }, machine.state),
        h('span', { id: 'build', style: { marginInlineStart: 'auto' } }, `build ${__BUILD_ID__}`),
      ),
    ), hud);
  }
  function showNotice(notice: string) {
    notices.push(notice);
    drawHud();
  }
  const watchdog = new FrameWatchdog(gap => report('hang', new Error(`No game frame for ${Math.round(gap)} ms`)));
  // Loading covers boot, a case that is still opening, any visible loading screen and the
  // current scene load. The watchdog stands down while loading. A state change alone does
  // not stand it down: a stall in any other transition is a hang.
  let sceneLoad = 0;
  let sceneLoading = false;
  let casesOpening = 0;
  // The first frames after a scene load compile the new diorama's shaders.
  let settleFrames = 0;
  // The look probe stops the animation loop and draws frames itself (test builds only).
  let loopStopped = false;
  // A case that failed to open stays on its intro screen, with Retry and Return. That
  // screen is play, so only a case that is still opening counts as loading.
  const loadingNow = () => currentState === 'boot' || (currentState === 'caseIntro' && casesOpening > 0) ||
    sceneLoading || !!loadingScreen?.visible();
  // Hidden time is never play time.
  const playing = () => !document.hidden && !loopStopped && !loadingNow();
  // Loading time is not play time either. When play resumes, the deadline starts again,
  // so a frame that never comes is still a hang.
  const restartDeadline = () => {
    if (playing()) watchdog.reset(performance.now());
  };
  bus.on('state:change', ({ to }) => {
    currentState = to;
    // The game moved on after any earlier error, so it did not crash.
    if (!contextLost) clearCrashNote();
    drawHud();
  });
  drawHud();

  const override = requestedTier(location.search, settingsStore.load().qualityTierOverride);
  const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: override === 'webgl2' });
  await renderer.init();
  const tier = resolveTier(override, renderer.coordinateSystem === WebGPUCoordinateSystem, matchMedia('(pointer: coarse)').matches);
  renderer.setPixelRatio(Math.min(devicePixelRatio, tier === 'webgpu-high' ? 2 : 1));
  renderer.shadowMap.enabled = true;

  const scene = new Scene();
  trackSceneMeshes(scene);
  if (lookFixture) {
    const { addClaySample } = await import('../tests/e2e/title/look-fixture');
    addClaySample(scene);
  }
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
  const defaultDistance = camera.position.distanceTo(target);
  const showingTitleDiorama = () => machine.state === 'title' && !lookFixture;
  function resize() {
    const { clientWidth: width, clientHeight: height } = canvas;
    camera.aspect = width / height;
    if (showingTitleDiorama()) camera.setFocalLength(58);
    else {
      const halfHeight = Math.max(3, 3 / camera.aspect);
      camera.fov = MathUtils.radToDeg(2 * Math.atan(halfHeight / defaultDistance));
    }
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
  }
  resize();
  window.addEventListener('resize', resize);
  bus.on('state:change', ({ from, to }) => {
    if (from === 'title') {
      canvas.style.background = '';
      canvas.setAttribute('aria-label', 'Salt works diorama');
    }
    if (from === 'title' || to === 'title') resize();
  });

  const modules = import.meta.glob<GameSystem>(['./*/system.ts', '!./core/system.ts'], {
    eager: true, import: 'default',
  });
  const ctx: GameContext = {
    renderer, scene, camera, clock, events: bus, state: machine, settings: settingsStore,
    save: saveStore, tier, uiRoot, services: new ServiceRegistry(),
  };
  const systems = new SystemRunner(ctx, Object.values(modules));
  const ids = await systems.init((id, error) => {
    report('startup', error);
    showNotice(`System ${id} failed to initialize: ${error instanceof Error ? error.message : String(error)}`);
  });
  console.info(`Systems: ${ids.join(', ')}`);
  if (lookFixture) {
    // The look probe stops the loop and draws GPU-synchronised frames itself, and it does
    // not restart the loop. That time is the test's: the watchdog stays down until the
    // animation loop draws again.
    const setLoop = renderer.setAnimationLoop.bind(renderer);
    renderer.setAnimationLoop = callback => {
      loopStopped = callback === null;
      if (loopStopped) watchdog.reset();
      return setLoop(callback);
    };
  }
  // A system that failed to initialize provides no service, and it has already reported
  // its own error. Boot goes on without that service, so the title still opens.
  function service<K extends keyof Services>(name: K): Services[K] | undefined {
    try {
      return ctx.services.get(name);
    } catch {
      return undefined;
    }
  }
  const diorama = service('diorama');
  if (diorama) {
    const loadScene = diorama.load.bind(diorama);
    diorama.load = async id => {
      // Each load supersedes the one before it, which can stay pending long after play
      // resumes. Only the newest load keeps the watchdog down.
      const load = ++sceneLoad;
      sceneLoading = true;
      try {
        return await loadScene(id);
      } finally {
        if (load === sceneLoad) {
          sceneLoading = false;
          settleFrames = 2;
          restartDeadline();
        }
      }
    };
  }
  const cases = service('caseRuntime');
  if (cases) {
    const startCase = cases.start.bind(cases);
    cases.start = async id => {
      casesOpening++;
      try {
        return await startCase(id);
      } finally {
        casesOpening--;
        restartDeadline();
      }
    };
  }

  let frameDrawn: (() => void) | undefined;
  let titleLoaded = false;
  function renderFrame(alpha: number) {
    if (showingTitleDiorama() && !titleLoaded) return;
    systems.frame(alpha);
    renderer.render(scene, camera);
    loadingScreen?.frameDrawn();
    frameDrawn?.();
  }
  if (import.meta.env.VITE_TEST_HOOKS === '1') {
    const debug = createTestHook({ buildId: __BUILD_ID__, tier, clock, bus, machine, renderFrame });
    // A hook step runs many fixed ticks in one call; that time is the test's, not a hang.
    const step = debug.hook.step;
    debug.hook.step = frames => {
      step(frames);
      if (watchdog.watching()) watchdog.reset(performance.now());
    };
    window.__salt = debug.hook;
    frameDrawn = debug.frameDrawn;
  }
  machine.goto('title');
  async function loadTitle() {
    if (!showingTitleDiorama()) return;
    try {
      await ctx.services.get('diorama').load('title');
      titleLoaded = true;
      if (machine.state === 'title') canvas.setAttribute('aria-label', 'Pump-house diorama at dusk');
    } catch {
      if (machine.state === 'title') {
        loadingScreen?.dismiss();
        showNotice('The pump-house diorama could not be loaded.');
        frameDrawn?.(); // The title remains usable on its still.
      }
    }
  }
  // Give the menu a paint before fetching the intact models. Case loads can supersede this one.
  requestAnimationFrame(() => requestAnimationFrame(() => { void loadTitle(); }));
  let previous: number | undefined;
  document.addEventListener('visibilitychange', () => {
    previous = undefined;
    // A tab that becomes visible during play must draw its next frame within the
    // deadline, counted from now.
    watchdog.reset(playing() ? performance.now() : undefined);
  });
  window.setInterval(() => {
    if (!watchdog.watching()) restartDeadline();
    else if (playing()) watchdog.check(performance.now());
  }, 1000);
  await renderer.setAnimationLoop(now => {
    const time = performance.now();
    if (!playing()) watchdog.reset();
    else if (!watchdog.watching()) watchdog.reset(time);
    else watchdog.frame(time);
    const alpha = clock.advance(previous === undefined ? 0 : Math.max(0, now - previous) / 1000);
    previous = now;
    renderFrame(alpha);
    // A settling frame can compile shaders for a long time. Its own length belongs to the
    // load, so the deadline starts again when it ends. The gaps around it still count.
    if (settleFrames > 0) {
      settleFrames--;
      restartDeadline();
    } else if (!watchdog.watching()) {
      restartDeadline();
    }
  });
}

void boot().catch(error => {
  report('startup', error);
  const hud = document.getElementById('hud')!;
  const detail = error instanceof Error ? error.message : String(error);
  render(h('p', { role: 'alert' }, `Unable to draw the diorama. ${detail}`), hud);
});
