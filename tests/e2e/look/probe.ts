import { StatsProfiler } from 'stats-gl';
import { Mesh, NodeMaterial, RenderTarget, Vector3 } from 'three/webgpu';
import type { GameSystem, LookService, MaterialKind } from '../../../src/core/system';
import look from '../../../src/render/system';

declare global {
  interface Window {
    lookProbe: {
      setLight: LookService['setLight'];
      setFocus: LookService['setFocus'];
      swatch(kind: MaterialKind, color: string): void;
      clayCenter: [number, number];
      capture(): Promise<string>;
      measure(): Promise<number>;
    };
  }
}

// Loaded only by the Playwright page, before main boots the real system.
const system: GameSystem = look;
const init = system.init;
system.init = async function (ctx) {
  await init.call(this, ctx);
  const service = ctx.services.get('look');
  const box = ctx.scene.children.find(child => child instanceof Mesh && child.position.y === 1);
  if (!(box instanceof Mesh && box.material instanceof NodeMaterial)) {
    throw new Error('The title box must use the look service clay material');
  }
  box.geometry.deleteAttribute('uv');
  ctx.camera.updateMatrixWorld();
  const center = box.getWorldPosition(new Vector3()).project(ctx.camera);
  // A restricted Mac cannot allocate a presentable IOSurface. The same final
  // lens pass can render into an RGBA8 target for WebGPU readback instead.
  const output = location.search.includes('readback=1') && ctx.tier !== 'webgl2'
    ? new RenderTarget(ctx.renderer.domElement.width, ctx.renderer.domElement.height) : null;
  if (output) ctx.renderer.setOutputRenderTarget(output);
  window.lookProbe = {
    setLight: (preset, seconds) => service.setLight(preset, seconds),
    setFocus: point => service.setFocus(point),
    swatch(kind, color) { box.material = service.material(kind, { color }); },
    clayCenter: [(1 + center.x) / 2, (1 - center.y) / 2],
    async capture() {
      window.__salt!.step(0);
      if (!output) return '#scene';
      const { width, height } = output;
      const pixels = await ctx.renderer.readRenderTargetPixelsAsync(output, 0, 0, width, height);
      const canvas = document.querySelector<HTMLCanvasElement>('#readback') ?? document.createElement('canvas');
      canvas.id = 'readback';
      canvas.width = width;
      canvas.height = height;
      canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh';
      const context = canvas.getContext('2d')!;
      const image = context.createImageData(width, height);
      image.data.set(new Uint8Array(pixels.buffer, pixels.byteOffset, pixels.byteLength));
      context.putImageData(image, 0, 0);
      document.body.append(canvas);
      return '#readback';
    },
    async measure() {
      await ctx.renderer.setAnimationLoop(null);
      const canvas = ctx.renderer.domElement;
      const gl = ctx.tier === 'webgl2' ? canvas.getContext('webgl2') : null;
      const context = ctx.renderer.getContext();
      const gpu = ctx.tier !== 'webgl2' && context instanceof GPUCanvasContext
        ? context.getConfiguration()?.device : null;
      if (!gl && !gpu) throw new Error('Missing rendering context for frame timing');
      const pixel = new Uint8Array(4);
      const stats = new StatsProfiler();
      const samples: number[] = [];
      for (let i = 0; i < 26; i++) {
        await new Promise(requestAnimationFrame);
        stats.begin();
        window.__salt!.step(1);
        // Include GPU completion so headless command buffering cannot inflate throughput.
        if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        if (gpu) await gpu.queue.onSubmittedWorkDone();
        stats.end();
        stats.update();
        if (i >= 5) samples.push(stats.getData().cpu);
      }
      stats.dispose();
      return samples.sort((a, b) => a - b)[10];
    },
  };
};
