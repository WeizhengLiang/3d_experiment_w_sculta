import { readFileSync } from 'node:fs';
import { NodeIO, type GLTF } from '@gltf-transform/core';
import { assert, expect, it } from 'vitest';
import diorama from '../../../content/dioramas/caravan-stop.json';

it.each([
  { id: 'cart-wheel-west', library: 'caravan-cart', material: 'metal' },
  { id: 'cart-bed-sand', library: 'storm-sand', material: 'salt' },
  { id: 'stall-canopy-sand', library: 'storm-sand', material: 'salt' },
])('$id uses the named mesh from the shipped $library GLB', async ({ id, library, material }) => {
  const uri = `./assets/pieces/${library}.glb`;
  const glb = readFileSync(`public/${uri}`);
  const { json } = await new NodeIO().binaryToJSON(glb);
  const node = json.nodes?.find(node => node.name === id);
  assert.isDefined(node?.mesh, id);
  const mesh = json.meshes?.[node.mesh];
  assert.isDefined(mesh, id);

  // The inline glTF addresses the whole GLB, including the header, JSON chunk and BIN header.
  const binaryStart = 12 + 8 + glb.readUInt32LE(12) + 8;
  const accessors: GLTF.IAccessor[] = [];
  const bufferViews: GLTF.IBufferView[] = [];
  function copyAccessor(index: number) {
    const accessor = json.accessors?.[index];
    assert.isDefined(accessor?.bufferView);
    const view = json.bufferViews?.[accessor.bufferView];
    assert.isDefined(view);
    const bufferView = bufferViews.length;
    bufferViews.push({ ...view, byteOffset: binaryStart + (view.byteOffset ?? 0) });
    return accessors.push({ ...accessor, bufferView }) - 1;
  }
  const primitives = mesh.primitives.map(({ attributes, indices, material: _material, ...rest }) => {
    assert.isDefined(indices);
    return {
      ...rest,
      attributes: Object.fromEntries(Object.entries(attributes).map(([name, index]) => [name, copyAccessor(index)])),
      indices: copyAccessor(indices),
    };
  });

  const clue = diorama.models.find(model => model.id === id);
  assert.isDefined(clue);
  expect(clue).toMatchObject({ clickable: true, material, at: [0, -10000, 0], rotDeg: [0, 0, 0] });
  expect(clue.url).toMatch(/^data:,/);
  expect(JSON.parse(decodeURIComponent(clue.url.slice('data:,'.length)))).toEqual({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }], meshes: [{ name: id, primitives }],
    accessors, bufferViews, buffers: [{ uri, byteLength: glb.length }],
  });
});
