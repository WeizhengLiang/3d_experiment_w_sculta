import {
  DepthTexture, HalfFloatType, RenderPipeline, RenderTarget, Vector2, Vector3,
  type PerspectiveCamera, type Scene, type WebGPURenderer,
} from 'three/webgpu';
import { perspectiveDepthToViewZ, screenSize, screenUV, texture, uniform, vec2 } from 'three/tsl';
import type { Tier } from '../core/tier';

export function createLens(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, tier: Tier, focus: Vector3) {
  const depthTexture = new DepthTexture(1, 1);
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthTexture });
  const viewFocus = new Vector3();
  const size = new Vector2();
  const focalPlane = uniform(1);
  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const tanHalfFov = uniform(1);
  const tilt = 0.28;
  const depth = perspectiveDepthToViewZ(texture(depthTexture, screenUV).r, near, far).negate();
  const viewY = screenUV.y.mul(-2).add(1).mul(tanHalfFov).mul(depth);
  const defocus = depth.add(viewY.mul(tilt)).sub(focalPlane).abs().div(depth.max(0.01));
  const radius = defocus.mul(0.022).min(0.008).mul(screenSize.y).div(screenSize);

  const color = texture(target.texture, screenUV);
  const taps = { webgl2: 4, 'webgpu-low': 8, 'webgpu-high': 16 }[tier];
  let sum = color.rgb;
  for (let i = 0; i < taps; i++) {
    // A sunflower disk samples the lens aperture without a preferred blur axis.
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt((i + 0.5) / taps);
    const offset = vec2(r * Math.cos(angle), r * Math.sin(angle)).mul(radius);
    sum = sum.add(color.sample(screenUV.add(offset)).rgb);
  }
  const pipeline = new RenderPipeline(renderer, sum.div(taps + 1));

  // main draws once after system.frame. Present that completed color/depth pair
  // through the lens, leaving nested shadow and offscreen renders alone.
  const previous = scene.onAfterRender;
  scene.onAfterRender = function (...args) {
    previous.apply(this, args);
    if (args[2] !== camera || renderer.getRenderTarget() !== target) return;
    renderer.setRenderTarget(null);
    pipeline.render();
  };
  return {
    beginFrame() {
      if (!renderer.isOutputTarget) return;
      renderer.getDrawingBufferSize(size);
      target.setSize(size.x, size.y);
      camera.updateWorldMatrix(true, false);
      viewFocus.copy(focus).applyMatrix4(camera.matrixWorldInverse);
      focalPlane.value = -viewFocus.z + tilt * viewFocus.y;
      near.value = camera.near;
      far.value = camera.far;
      tanHalfFov.value = 1 / camera.projectionMatrix.elements[5];
      renderer.setRenderTarget(target);
    },
    dispose() {
      scene.onAfterRender = previous;
      if (renderer.getRenderTarget() === target) renderer.setRenderTarget(null);
      pipeline.dispose();
      target.dispose();
    },
  };
}
