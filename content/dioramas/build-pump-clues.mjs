import { readFileSync } from 'node:fs';

// Print the five manifest model entries after a fracture rebake. Each glTF
// selects one mesh from the shared GLB, in the local coordinates used by replay.
const read = path => readFileSync(new URL(path, import.meta.url));
const { clues } = JSON.parse(read('../cases/case1.json'));
const sourceUrl = './assets/pieces/pump-house.glb';
const glb = read('../../public/assets/pieces/pump-house.glb');
const jsonEnd = 20 + glb.readUInt32LE(12);
const source = JSON.parse(glb.toString('utf8', 20, jsonEnd));
const binaryStart = jsonEnd + 8;

const models = clues.map(({ objectId }) => {
  const node = source.nodes.find(node => node.name === objectId);
  if (!node) throw new Error('Missing recorded mesh ' + objectId);
  const mesh = source.meshes[node.mesh];
  const accessors = [];
  const bufferViews = [];
  function accessor(index) {
    const attribute = source.accessors[index];
    const view = source.bufferViews[attribute.bufferView];
    const bufferView = bufferViews.push({ ...view, byteOffset: binaryStart + (view.byteOffset ?? 0) }) - 1;
    return accessors.push({ ...attribute, bufferView }) - 1;
  }
  const primitives = mesh.primitives.map(primitive => ({
    attributes: Object.fromEntries(Object.entries(primitive.attributes).map(([name, index]) => [name, accessor(index)])),
    indices: accessor(primitive.indices),
  }));
  const gltf = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }], meshes: [{ name: objectId, primitives }],
    accessors, bufferViews, buffers: [{ uri: sourceUrl, byteLength: glb.length }],
  };
  // Escape the slash in the buffer URI so the glTF loader resolves it from the game URL.
  const url = 'data:,' + encodeURIComponent(JSON.stringify(gltf));
  const inner = mesh.primitives.map(p => source.materials[p.material]).find(m => m.extras?.inner);
  // Stage beyond the camera's 2 km far plane until replay places the mesh at its first pose.
  return { id: objectId, url, at: [0, -10000, 0], rotDeg: [0, 0, 0], material: inner.extras.kind, clickable: true };
});
console.log(JSON.stringify(models, null, 2));
