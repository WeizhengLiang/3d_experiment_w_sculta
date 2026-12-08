import { readFile } from 'node:fs/promises';
import { Color, Mesh, NodeMaterial } from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { expect, it, onTestFinished, vi } from 'vitest';
import pump from '../../../content/dioramas/pump-house.json';
import { makeMaterial } from '../../../src/render/materials';
import { loadModels } from '../../../src/scene/load-models';
import { dioramaSchema } from '../../../src/scene/manifest';

it.each(['clay', 'wood', 'metal'])('keeps the baked linear colour of %s fracture faces', async kind => {
  const manifest = dioramaSchema.parse({ ...pump, models: [pump.models[0]] });
  const faces: { mesh: Mesh; color: Color }[] = [];
  const load = vi.spyOn(GLTFLoader.prototype, 'loadAsync').mockImplementation(async function (this: GLTFLoader, url) {
    const bytes = await readFile(new URL(url, new URL('../../../public/', import.meta.url)));
    const gltf = await this.parseAsync(Uint8Array.from(bytes).buffer, '');
    gltf.scene.traverse(node => {
      if (node instanceof Mesh && node.material.userData.inner && node.material.userData.kind === kind) {
        faces.push({ mesh: node, color: node.material.color.clone() });
      }
    });
    return gltf;
  });
  onTestFinished(() => load.mockRestore());
  const models = await loadModels(manifest, makeMaterial);
  onTestFinished(() => models.dispose());
  expect(faces.length).toBeGreaterThan(0);
  for (const { mesh, color } of faces) {
    const material = mesh.material;
    expect(material).toBeInstanceOf(NodeMaterial);
    if (!('color' in material) || !(material.color instanceof Color)) throw new Error(mesh.name + ' has no colour');
    expect(material.color.toArray(), mesh.name).toEqual(color.toArray());
  }
});
