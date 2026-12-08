import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Box3, Quaternion, Vector3 } from 'three';
import { cm, colliders } from './colliders';
import type { Pose } from '../../src/physics/track.ts';

function addDirection(directions: Vector3[], v: Vector3) {
  if (v.lengthSq() < 1e-22) return;
  v.normalize();
  if (!directions.some(axis => Math.abs(axis.dot(v)) > 1 - 1e-10)) directions.push(v);
}

/** Read the cooked Rapier polytope, including its triangulation and volume. */
export function polytope(world: rapier.World, points: number[]) {
  const [desc] = colliders({ id: 'audit', hulls: [points] });
  const c = world.createCollider(desc);
  const offset = c.translation();
  const xyz = c.vertices(), faces = c.indices();
  if (!faces) throw new Error('Convex hull has no faces');
  const vertices: Vector3[] = [], normals: Vector3[] = [], edges: Vector3[] = [];
  for (let i = 0; i < xyz.length; i += 3) vertices.push(new Vector3().fromArray(xyz, i).add(offset).divideScalar(cm));
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, d] = [vertices[faces[i]], vertices[faces[i + 1]], vertices[faces[i + 2]]];
    const ab = b.clone().sub(a), ad = d.clone().sub(a);
    addDirection(normals, ab.clone().cross(ad));
    for (const edge of [ab, ad, d.clone().sub(b)]) addDirection(edges, edge);
  }
  const volume = c.volume() / cm ** 3;
  world.removeCollider(c, false);
  return { vertices, normals, edges, volume };
}
type Polytope = ReturnType<typeof polytope>;

export function place(parts: Polytope[], pose: Pose) {
  const q = new Quaternion().fromArray(pose, 3).normalize(), p = new Vector3().fromArray(pose);
  const rotate = (v: Vector3) => v.clone().applyQuaternion(q);
  const hulls = parts.map(part => {
    const vertices = part.vertices.map(v => rotate(v).add(p));
    return { vertices, normals: part.normals.map(rotate), edges: part.edges.map(rotate),
      bounds: new Box3().setFromPoints(vertices) };
  });
  return { hulls, bounds: hulls.reduce((box, h) => box.union(h.bounds), new Box3()) };
}
type Placed = ReturnType<typeof place>;

/** Minimum separating translation along a face normal or a cross product of two edges. */
export function depth(a: Placed, b: Placed, margin = 0, contactNormal?: Vector3) {
  const near = (left: Box3, right: Box3) => margin
    ? left.clone().expandByScalar(margin).intersectsBox(right)
    : left.intersectsBox(right);
  if (!near(a.bounds, b.bounds)) return 0;
  let deepest = 0;
  for (const left of a.hulls) for (const right of b.hulls) {
    if (!near(left.bounds, right.bounds)) continue;
    let min = Infinity;
    const shallowestAxis = contactNormal && new Vector3();
    function project(axis: Vector3) {
      let lo = Infinity, hi = -Infinity, lo2 = Infinity, hi2 = -Infinity;
      for (const v of left.vertices) { const t = axis.dot(v); lo = Math.min(lo, t); hi = Math.max(hi, t); }
      for (const v of right.vertices) { const t = axis.dot(v); lo2 = Math.min(lo2, t); hi2 = Math.max(hi2, t); }
      const negative = hi - lo2, positive = hi2 - lo;
      const overlap = Math.min(negative, positive) + margin;
      if (overlap < min) {
        min = overlap;
        shallowestAxis?.copy(axis);
      }
      return min <= deepest;
    }
    if (left.normals.some(project) || right.normals.some(project)) continue;
    const cross = new Vector3();
    outer: for (const u of left.edges) for (const v of right.edges) {
      cross.crossVectors(u, v);
      if (cross.lengthSq() > 1e-16 && project(cross.normalize())) break outer;
    }
    if (min > deepest) {
      deepest = min;
      if (contactNormal && shallowestAxis) contactNormal.copy(shallowestAxis);
    }
  }
  return deepest;
}
