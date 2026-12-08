import {
  Group, MathUtils, Mesh, SkinnedMesh, Texture, type BufferGeometry, type Material, type Skeleton,
} from 'three/webgpu';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Diorama, MaterialKind } from '../core/system';

export async function loadModels(manifest: Diorama, materialFor: (kind: MaterialKind) => Material) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const root = new Group();
  root.name = manifest.id;
  const objects = new Map<string, Group>();
  const geometry = new Set<BufferGeometry>();
  const skeletons = new Set<Skeleton>();
  const originalMaterials = new Set<Material>();
  const textures = new Set<Texture>();

  function dispose() {
    root.removeFromParent();
    for (const item of geometry) item.dispose();
    for (const item of skeletons) item.dispose();
  }

  // Wait for every GLB so a late completion cannot escape cleanup after a sibling fails.
  const results = await Promise.allSettled(manifest.models.map(async model => {
    const { scene } = await loader.loadAsync(model.url);
    scene.traverse(node => {
      if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
      if (!(node instanceof Mesh)) return;
      geometry.add(node.geometry);
      for (const material of [node.material].flat()) originalMaterials.add(material);
    });
    const material = materialFor(model.material);
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.material = material;
      node.castShadow = node.receiveShadow = true;
    });
    scene.name = model.id;
    scene.position.fromArray(model.at);
    const [x, y, z] = model.rotDeg;
    scene.rotation.set(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z));
    return scene;
  }));

  // Imported materials are unused once the diorama's replacements are installed.
  for (const material of originalMaterials) {
    for (const value of Object.values(material)) if (value instanceof Texture) textures.add(value);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();

  const failure = results.find(result => result.status === 'rejected');
  if (failure) {
    dispose();
    throw failure.reason;
  }
  for (const result of results) {
    if (result.status === 'fulfilled') {
      objects.set(result.value.name, result.value);
      root.add(result.value);
    }
  }
  return { root, objects, dispose };
}
