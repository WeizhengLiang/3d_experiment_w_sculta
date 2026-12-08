// Export the fixed diorama models in the same metre, Y-up frame as the track.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MathUtils, Mesh, Vector3 } from 'three';
import { runnerImport } from 'vite';

const root = new URL('../../', import.meta.url);
const { module: { loadScene } } = await runnerImport(fileURLToPath(new URL('mesh.ts', import.meta.url)));
const diorama = JSON.parse(await readFile(new URL('content/dioramas/pump-house.json', root), 'utf8'));
const solids = [];
for (const model of diorama.models) {
  if (model.breakable || model.url.startsWith('data:')) continue;
  const node = await loadScene(fileURLToPath(new URL(model.url, new URL('public/', root))));
  node.position.fromArray(model.at);
  node.rotation.set(...model.rotDeg.map(MathUtils.degToRad));
  node.updateMatrixWorld(true);
  const vertices = [], triangles = [], weld = new Map();
  const point = new Vector3();
  node.traverse(mesh => {
    if (!(mesh instanceof Mesh)) return;
    const { index, attributes: { position } } = mesh.geometry;
    const local = [];
    for (let i = 0; i < position.count; i++) {
      point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      const key = point.toArray().map(v => Math.round(v * 1e6)).join(',');
      if (!weld.has(key)) {
        weld.set(key, vertices.length);
        vertices.push(point.toArray());
      }
      local.push(weld.get(key));
    }
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const face = [0, 1, 2].map(j => local[index ? index.getX(i + j) : i + j]);
      if (new Set(face).size === 3) triangles.push(face);
    }
  });
  solids.push({ id: 'scene/' + model.id, vertices, triangles });
}
await writeFile(process.argv[2], JSON.stringify(solids));
