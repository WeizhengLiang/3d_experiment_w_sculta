import { readFileSync } from 'node:fs';
import { Mesh, Triangle, Vector3, type Object3D } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export async function loadScene(path: string) {
  const glb = Uint8Array.from(readFileSync(path));
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(glb.buffer, '');
  scene.updateMatrixWorld(true);
  return scene;
}

export function measure(root: Object3D) {
  let volume = 0, triangles = 0;
  const materials = new Set<string>();
  const inner: Triangle[] = [];
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    // GLTFLoader builds a separate mesh for each glTF material primitive.
    const material = node.material.name;
    materials.add(material);
    const { index, attributes } = node.geometry;
    const vertex = (i: number) => new Vector3()
      .fromBufferAttribute(attributes.position, index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
    const count = index?.count ?? attributes.position.count;
    for (let i = 0; i < count; i += 3) {
      const a = vertex(i), b = vertex(i + 1), c = vertex(i + 2);
      const cross = b.clone().sub(a).cross(c.clone().sub(a));
      volume += a.dot(cross) / 6;
      triangles++;
      if (material.endsWith('.inner') && cross.lengthSq() > 1e-18) {
        inner.push(new Triangle(a, b, c));
      }
    }
  });
  return { volume, triangles, materials, inner };
}

export function lowestVertex(root: Object3D) {
  let lowest = Infinity;
  const v = new Vector3();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const vertices = node.geometry.getAttribute('position');
    for (let i = 0; i < vertices.count; i++) {
      lowest = Math.min(lowest, v.fromBufferAttribute(vertices, i).applyMatrix4(node.matrixWorld).y);
    }
  });
  return lowest;
}

// Express rendered vertices in the node's track frame. glTF primitives can
// have child transforms (and duplicate vertices at material and normal seams).
export function localVertices(root: Object3D) {
  const inverse = root.matrixWorld.clone().invert();
  const vertices = new Map<string, Vector3>();
  root.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const points = node.geometry.getAttribute('position');
    for (let i = 0; i < points.count; i++) {
      const v = new Vector3().fromBufferAttribute(points, i).applyMatrix4(node.matrixWorld).applyMatrix4(inverse);
      vertices.set(v.toArray().join(','), v);
    }
  });
  return [...vertices.values()];
}
