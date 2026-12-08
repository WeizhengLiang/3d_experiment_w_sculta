import { Vector3, type Material } from 'three/webgpu';
import type { Diorama, GameContext, GameSystem, MaterialKind } from '../core/system';
import { rigFor } from './camera-rig';
import type { loadModels } from './load-models';
import { loadManifest } from './manifest';

// Vite emits source-tree manifests as assets in a production build.
const manifestUrls = import.meta.glob<string>('../../content/dioramas/*.json', {
  eager: true, import: 'default', query: '?url&no-inline',
});

function install(ctx: GameContext) {
  // A headless context has no asset host or rendered scene. Keep the foundation's empty diorama contract.
  if (import.meta.env.SSR && typeof document === 'undefined') {
    ctx.services.provide('diorama', {
      async load(id) {
        return {
          id, sizeM: [0, 0], models: [], light: 'calm',
          camera: { target: [0, 0, 0], distance: 1, pitchDeg: 0, yawDeg: 0, orbitLimitDeg: 0, zoom: [1, 1] },
        };
      },
      current: () => null,
      object: () => undefined,
    });
    return;
  }

  let active: { manifest: Diorama; models: Awaited<ReturnType<typeof loadModels>> } | null = null;
  const outerMaterials = new Map<MaterialKind, Material>();
  const innerMaterials = new Map<MaterialKind, Material>();
  let generation = 0;
  const rig = rigFor(ctx.camera);
  const lastFocus = new Vector3();
  rig.setReducedMotion(ctx.settings.load().reducedMotion);
  const off = ctx.events.on('settings:change', ({ settings }) => rig.setReducedMotion(settings.reducedMotion));

  ctx.services.provide('diorama', {
    current: () => active?.manifest ?? null,
    object: id => active?.models.object(id),
    async load(id) {
      const request = ++generation;
      const url = manifestUrls[`../../content/dioramas/${id}.json`]
        ?? `${import.meta.env.BASE_URL}content/dioramas/${encodeURIComponent(id)}.json`;
      const manifest = await loadManifest(id, url);
      const picking = ctx.services.get('picking');
      const look = ctx.services.get('look');
      const { loadModels } = await import('./load-models');
      const superseded = () => new DOMException(`Diorama load superseded: ${id}`, 'AbortError');
      if (generation !== request) throw superseded();
      const models = await loadModels(manifest, (kind, opts) => {
        if (generation !== request) throw superseded();
        const materials = opts?.inner ? innerMaterials : outerMaterials;
        let material = materials.get(kind);
        if (!material) {
          material = look.material(kind, opts);
          materials.set(kind, material);
        }
        return material;
      });
      if (generation !== request) {
        models.dispose();
        throw superseded();
      }

      const previous = active;
      active = { manifest, models };
      ctx.scene.add(models.root);
      rig.configure(manifest.camera, [...models.objects.values()]);
      picking.setClickable(manifest.models.filter(model => model.clickable).map(model => model.id));
      previous?.models.dispose();
      look.setLight(manifest.light);
      look.setFocus(manifest.camera.target);
      lastFocus.copy(rig.target);
      return manifest;
    },
  });
  return {
    rig,
    draw(alpha: number) {
      if (!active) return;
      rig.draw(alpha);
      if (!lastFocus.equals(rig.target)) {
        ctx.services.get('look').setFocus(rig.target.toArray());
        lastFocus.copy(rig.target);
      }
    },
    dispose() {
      generation++;
      off();
      rig.clear();
      if (active) {
        ctx.services.get('picking').setClickable([]);
        active.models.dispose();
        active = null;
      }
      for (const material of [...outerMaterials.values(), ...innerMaterials.values()]) material.dispose();
    },
  };
}

let scene: ReturnType<typeof install> | undefined;
export default {
  id: 'scene', order: 60,
  init(ctx) { scene = install(ctx); },
  fixedUpdate(_ctx, seconds) { scene?.rig.step(seconds); },
  frame(_ctx, alpha) { scene?.draw(alpha); },
  dispose() { scene?.dispose(); scene = undefined; },
} satisfies GameSystem;
