import {
  DepthTexture, HalfFloatType, NearestFilter, RenderPipeline, RenderTarget, Vector2, Vector3,
  type Node, type PerspectiveCamera, type Scene, type WebGPURenderer,
} from 'three/webgpu';
import { float, perspectiveDepthToViewZ, screenSize, screenUV, texture, uniform, vec2 } from 'three/tsl';
import type { Tier } from '../core/tier';

export function createLens(renderer: WebGPURenderer, scene: Scene, camera: PerspectiveCamera, tier: Tier, focus: Vector3) {
  const depthTexture = new DepthTexture(1, 1);
  const target = new RenderTarget(1, 1, { type: HalfFloatType, depthTexture });
  // Fetch colour and depth from the same texel. A bilinear colour tap would
  // already contain its neighbour's silhouette before the depth comparison.
  target.texture.minFilter = target.texture.magFilter = NearestFilter;
  const viewFocus = new Vector3();
  const size = new Vector2();
  const focalPlane = uniform(1);
  const near = uniform(camera.near);
  const far = uniform(camera.far);
  const tanHalfFov = uniform(1);
  const tilt = 0.28;
  const depthMap = texture(depthTexture, screenUV);
  const depth = perspectiveDepthToViewZ(depthMap.r, near, far).negate();
  // Perspective buffer values are affine in 1/viewZ. This interval rejects
  // taps across a depth jump of roughly 2% at any camera distance.
  const depthTolerance = far.div(far.sub(near)).sub(depthMap.r).mul(0.02);
  const viewY = screenUV.y.mul(-2).add(1).mul(tanHalfFov).mul(depth);
  const defocus = depth.add(viewY.mul(tilt)).sub(focalPlane).abs().div(depth.max(0.01));
  const radius = defocus.mul(0.022).min(0.008).mul(screenSize.y).div(screenSize);

  const color = texture(target.texture, screenUV);
  const taps = { webgl2: 4, 'webgpu-low': 7, 'webgpu-high': 10 }[tier];
  let sum = color.rgb;
  let weight: Node<'float'> = float(1);
  for (let i = 0; i < taps; i++) {
    // A sunflower disk samples the lens aperture without a preferred blur axis.
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    const r = Math.sqrt((i + 0.5) / taps);
    const offset = vec2(r * Math.cos(angle), r * Math.sin(angle)).mul(radius);
    const uv = screenUV.add(offset);
    const sameSurface = depthMap.sample(uv).r.sub(depthMap.r).abs().lessThanEqual(depthTolerance);
    const accept = float(sameSurface);
    sum = sum.add(color.sample(uv).rgb.mul(accept));
    weight = weight.add(accept);
  }
  const pipeline = new RenderPipeline(renderer, sum.div(weight));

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
