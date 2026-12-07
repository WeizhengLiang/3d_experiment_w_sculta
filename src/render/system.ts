import { DirectionalLight, HemisphereLight, PCFShadowMap, Vector3 } from 'three/webgpu';
import type { GameContext, GameSystem } from '../core/system';
import { createLens } from './lens';
import { LookLighting } from './lighting';
import { makeMaterial } from './materials';
import { createStage } from './stage';

function install(ctx: GameContext) {
  const { scene, camera, tier, services } = ctx;
  const oldKey = scene.children.find(child => child instanceof DirectionalLight);
  const oldFill = scene.children.find(child => child instanceof HemisphereLight);
  const key = oldKey ?? new DirectionalLight();
  const fill = oldFill ?? new HemisphereLight();
  if (!oldKey) scene.add(key);
  if (!oldFill) scene.add(fill);
  key.castShadow = true;
  const resolution = tier === 'webgpu-high' ? 2048 : 1024;
  key.shadow.mapSize.set(resolution, resolution);
  key.shadow.radius = 2;
  key.shadow.normalBias = 0.014;

  const lighting = new LookLighting(key, fill);
  const previousSky = scene.backgroundNode;
  scene.backgroundNode = lighting.background;
  const stage = createStage(scene);
  const focus = new Vector3(0, 1, 0);
  let lens: ReturnType<typeof createLens> | undefined;
  services.provide('look', {
    material: makeMaterial,
    setLight: (preset, seconds) => lighting.setLight(preset, seconds),
    setFocus: point => { focus.fromArray(point); },
  });

  const diorama = services.get('diorama');
  let width = 0, depth = 0;
  return {
    lighting,
    frame() {
      const size = diorama.current()?.sizeM;
      if (size && size[0] > 0 && size[1] > 0 && (size[0] !== width || size[1] !== depth)) {
        [width, depth] = size;
        stage.setSize(width, depth);
        const extent = Math.hypot(width, depth) / 2 + 1;
        Object.assign(key.shadow.camera, { left: -extent, right: extent, top: extent, bottom: -extent });
        key.shadow.camera.updateProjectionMatrix();
      }
      if (!lens) {
        ctx.renderer.shadowMap.enabled = true;
        ctx.renderer.shadowMap.type = PCFShadowMap;
        lens = createLens(ctx.renderer, scene, camera, tier, focus);
      }
      lens.beginFrame();
    },
    dispose() {
      lens?.dispose();
      stage.dispose();
      scene.backgroundNode = previousSky;
      lighting.background.dispose();
      if (!oldKey) { scene.remove(key); key.dispose(); }
      if (!oldFill) { scene.remove(fill); fill.dispose(); }
    },
  };
}

let look: ReturnType<typeof install> | undefined;
export default {
  id: 'look', order: 90,
  init(ctx) { look = install(ctx); },
  fixedUpdate(_ctx, seconds) { look?.lighting.advance(seconds); },
  frame() { look?.frame(); },
  dispose() { look?.dispose(); look = undefined; },
} satisfies GameSystem;
