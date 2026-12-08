import {
  Color, Group, LoaderUtils, MathUtils, Mesh, SkinnedMesh, Texture, type BufferGeometry, type Material, type Object3D, type Skeleton,
} from 'three/webgpu';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import type { Diorama, LookService } from '../core/system';
import { materialKind } from './manifest';

type LoadGLB = (loader: GLTFLoader, url: string) => Promise<GLTF>;

// Cache bytes, so each diorama still owns and disposes its own meshes and geometry.
export function cachedPieceLoader(): LoadGLB {
  const files = new Map<string, Promise<ArrayBuffer>>();
  return async (loader, url) => {
    const absolute = new URL(url, document.baseURI);
    let file = files.get(absolute.href);
    if (!file) {
      file = fetch(absolute).then(response => {
        if (!response.ok) throw new Error(`Loading ${absolute.href} failed: HTTP ${response.status}`);
        return response.arrayBuffer();
      });
      files.set(absolute.href, file);
    }
    try {
      return await loader.parseAsync(await file, LoaderUtils.extractUrlBase(absolute.href));
    } catch (error) {
      if (files.get(absolute.href) === file) files.delete(absolute.href);
      throw error;
    }
  };
}

export async function loadModels(
  manifest: Diorama, materialFor: LookService['material'],
  loadPieces: LoadGLB = (loader, url) => loader.loadAsync(url),
) {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const root = new Group();
  root.name = manifest.id;
  const objects = new Map<string, Group>();
  const modelIds = new Set(manifest.models.map(model => model.id));
  const shards = new Map<string, Object3D>();
  const geometry = new Set<BufferGeometry>();
  const skeletons = new Set<Skeleton>();
  const originalMaterials = new Set<Material>();
  const textures = new Set<Texture>();

  function dispose() {
    root.removeFromParent();
    for (const item of geometry) item.dispose();
    for (const item of skeletons) item.dispose();
  }

  async function load(url: string, model: Diorama['models'][number], pieces: boolean) {
    const { scene } = await (pieces ? loadPieces(loader, url) : loader.loadAsync(url));
    scene.traverse(node => {
      if (node instanceof SkinnedMesh) skeletons.add(node.skeleton);
      if (!(node instanceof Mesh)) return;
      geometry.add(node.geometry);
      for (const material of [node.material].flat()) originalMaterials.add(material);
    });
    const outer = materialFor(model.material);
    function replace(source: Material) {
      if (!pieces || source.userData.inner !== true) return outer;
      const color = 'color' in source && source.color instanceof Color ? '#' + source.color.getHexString() : undefined;
      return materialFor(materialKind.parse(source.userData.kind), { inner: true, color });
    }
    scene.traverse(node => {
      if (!(node instanceof Mesh)) return;
      node.material = Array.isArray(node.material) ? node.material.map(replace) : replace(node.material);
      node.castShadow = node.receiveShadow = true;
    });
    if (pieces) {
      for (const id of Object.keys(model.breakable?.clickablePieces ?? {})) {
        if (!scene.children.some(shard => shard.name === id)) throw new Error(`Missing clickable piece ${id} in ${url}`);
      }
      for (const shard of scene.children) {
        if (modelIds.has(shard.name)) throw new Error('Shard id conflicts with model id: ' + shard.name);
        if (shards.has(shard.name)) throw new Error('Duplicate shard id: ' + shard.name);
        shards.set(shard.name, shard);
      }
      // Shards enter the rendered hierarchy only on their recorded break tick.
      scene.clear();
      return;
    }
    scene.name = model.id;
    scene.position.fromArray(model.at);
    const [x, y, z] = model.rotDeg;
    scene.rotation.set(MathUtils.degToRad(x), MathUtils.degToRad(y), MathUtils.degToRad(z));
    return scene;
  }

  // Wait for every GLB so a late completion cannot escape cleanup after a sibling fails.
  const results = await Promise.allSettled(manifest.models.flatMap(model => {
    const loads = [load(model.url, model, false)];
    if (model.breakable) loads.push(load(model.breakable.piecesUrl, model, true));
    return loads;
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
    if (result.status === 'fulfilled' && result.value) {
      objects.set(result.value.name, result.value);
      root.add(result.value);
    }
  }
  const breakableModels = manifest.models.filter(model => model.breakable).map(model => objects.get(model.id)!);
  function object(id: string) {
    const named = objects.get(id) ?? shards.get(id);
    if (named) return named;
    for (const model of breakableModels) {
      const member = model.getObjectByName(id);
      if (member) return member;
    }
  }
  return { root, objects, object, dispose };
}
