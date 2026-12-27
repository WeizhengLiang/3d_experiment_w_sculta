// Runs in the captured page, before main.ts (see game.mjs). It takes the game's frame loop
// off the wall clock: game time moves, and a frame is drawn, only when a capture tool asks.
import { RenderTarget } from 'three/webgpu';
import { FrameWatchdog } from '../../src/core/errors';
import type { GameContext, GameSystem } from '../../src/core/system';
import { Picking } from '../../src/input/picking';
import { rigFor } from '../../src/scene/camera-rig';
import world from '../../src/world/system';
import { StormWind } from '../../src/world/wind';

type Turn = { yaw: number; pitch: number; zoom: number };
type Move = Turn & { seconds: number; speed: number };

/** Copies each finished frame to a 2D canvas behind the interface. A WebGPU canvas cannot
 * present in every headless browser, but its frame can always be read back. */
function readback({ renderer }: GameContext) {
  const { width, height } = renderer.domElement;
  const output = new RenderTarget(width, height);
  // The first requests can come before the title scene has drawn anything to read.
  renderer.initRenderTarget(output);
  renderer.setOutputRenderTarget(output);
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none';
  document.querySelector('main')!.prepend(canvas);
  const screen = canvas.getContext('2d')!;
  const image = screen.createImageData(width, height);
  return async () => {
    const pixels = await renderer.readRenderTargetPixelsAsync(output, 0, 0, width, height);
    image.data.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
    screen.putImageData(image, 0, 0);
  };
}

function takeOver(ctx: GameContext) {
  const { clock, renderer, services } = ctx;
  const present = ctx.tier === 'webgl2' ? undefined : readback(ctx);
  clock.pause();
  // From here a frame comes when a tool asks for it, however long that takes. The game would
  // report the wait as a hang. The tools have their own deadlines (see game.mjs).
  FrameWatchdog.prototype.check = () => {};
  let hovered: string | null = null;
  ctx.events.on('pick:hover', ({ objectId }) => { hovered = objectId; });

  let requested: { resolve(): void; reject(reason: unknown): void } | undefined;
  const setLoop = renderer.setAnimationLoop.bind(renderer);
  // A constant time stamp: the loop itself never advances the clock.
  renderer.setAnimationLoop = draw => setLoop(draw && (() => {
    if (!requested) return;
    const { resolve, reject } = requested;
    requested = undefined;
    try {
      draw(0);
      Promise.resolve(present?.()).then(resolve, reject);
    } catch (error) {
      reject(error);
    }
  }));

  const stage = {
    /** Draws one frame of the current moment. */
    draw: () => new Promise<void>((resolve, reject) => { requested = { resolve, reject }; }),
    /** Runs whole 60 Hz ticks without drawing. Promises settle between ticks, as in play. */
    async step(ticks: number) {
      for (let i = 0; i < ticks; i++) {
        clock.step(1);
        await new Promise<void>(resolve => { queueMicrotask(resolve); });
      }
    },
    /** Waits for the web fonts of the text on the page. Reading `ready` starts any that new text needs. */
    async fonts() { await document.fonts.ready; },
    /** Moves the camera as a player's drag and wheel do, within the diorama's limits. */
    turn({ yaw, pitch, zoom }: Turn) {
      const rig = rigFor(ctx.camera);
      rig.orbit(yaw, pitch);
      rig.zoom(zoom);
    },
    /** Turns the camera, advances one film frame on the game clock and draws. */
    async film({ seconds, speed, ...turn }: Move) {
      stage.turn(turn);
      clock.timeScale = speed;
      clock.resume();
      clock.advance(seconds);
      clock.pause();
      await stage.draw();
    },
    /** Highlights one object as the pointer or the Tab key would. */
    glow(id: string | null) {
      const picking = services.get('picking');
      if (!(picking instanceof Picking)) throw new Error('Expected the game\'s own picking');
      if (id === null) return picking.hover(null);
      // The order leaves the scene after its last object. The next step starts it again.
      for (let i = 0; hovered !== id; i++) {
        if (i > 100) throw new Error(`"${id}" is not a visible target`);
        picking.cycle(false);
      }
    },
    /** The scene on the table, once its models are in place. */
    diorama: () => services.get('diorama').current()?.id,
  };

  // Storm grains move once a tick. In slow motion, carry them on between ticks as well.
  const wind = services.get('wind');
  if (!(wind instanceof StormWind)) throw new Error('Expected the storm wind');
  let ticked: number | undefined;
  const settle = () => {
    if (ticked !== undefined) wind.travel = ticked;
    ticked = undefined;
  };
  const system: GameSystem = world;
  system.fixedUpdate = settle;
  system.frame = (_ctx, alpha) => {
    settle();
    if (!alpha) return;
    ticked = wind.travel;
    const speed = Math.hypot(...wind.sample([0, 0, 0])) / wind.laneGain(0, 0);
    wind.travel += speed * alpha / 60;
  };
  return stage;
}

declare global { interface Window { __capture?: ReturnType<typeof takeOver> } }

const init = world.init;
(world as GameSystem).init = async ctx => {
  await init.call(world, ctx);
  window.__capture = takeOver(ctx);
};
