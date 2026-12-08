import { readFileSync } from 'node:fs';
import { Mesh, MeshStandardMaterial, type Material, type Object3D } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it, onTestFinished, vi } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
import { loadModels } from '../../../src/scene/load-models';
import { dioramaSchema } from '../../../src/scene/manifest';
import manifest from './fixtures/pump-house.json';

it('matches every case 1 track ID to an authored shard mesh in both directions', async () => {
  const track = collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/case1.json', 'utf8')));
  const outer = new MeshStandardMaterial();
  const interiors = new Map(['clay', 'metal', 'wood'].map(kind => [kind, new MeshStandardMaterial()]));
  const primitives = new Map<Mesh, Material>();
  const shards: Object3D[] = [];
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async function (this: GLTFLoader, url) {
    const bytes = Uint8Array.from(readFileSync('public' + url));
    const gltf = await this.parseAsync(bytes.buffer, '');
    if (url === manifest.models[0].breakable.piecesUrl) {
      for (const shard of gltf.scene.children) {
        expect(shard.getObjectByProperty('isMesh', true), shard.name).toBeDefined();
        shards.push(shard);
        shard.traverse(node => {
          if (node instanceof Mesh) {
            const { inner, kind } = node.material.userData;
            primitives.set(node, inner ? interiors.get(kind)! : outer);
          }
        });
      }
    }
    return gltf;
  });
  onTestFinished(() => load.mockRestore());
  const models = await loadModels(dioramaSchema.parse(manifest), (kind, opts) =>
    opts?.inner ? interiors.get(kind)! : outer);
  onTestFinished(() => models.dispose());

  const trackIds = track.breaks.flatMap(group => group.pieces.map(piece => piece.id));
  expect(trackIds.length).toBeGreaterThan(0);
  expect(shards.map(shard => shard.name).sort()).toEqual(trackIds.sort());
  for (const shard of shards) {
    expect(models.object(shard.name)).toBe(shard);
    expect(models.root.getObjectByName(shard.name)).toBeUndefined();
  }
  for (const group of track.breaks) expect(models.object(group.objectId)?.name).toBe(group.objectId);
  expect(new Set(primitives.values())).toEqual(new Set([outer, ...interiors.values()]));
  for (const [primitive, material] of primitives) expect(primitive.material).toBe(material);
});
