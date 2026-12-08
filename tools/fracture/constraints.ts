import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Vector3 } from 'three';
import { cm } from './colliders';
import { depth, place, polytope } from './contact';
import type { Pose } from '../../src/physics/track';

type Shape = ReturnType<typeof place>;
type Body = { body: rapier.RigidBody; hulls: number[][] };

// Contacts between thin BSP cells can survive the velocity solver. Project
// those residual constraints in the live world. Both released pieces receive
// the separation in proportion to inverse mass before the next integration.
export function positionConstraints(bodies: Body[], solids: { hulls: number[][] }[]) {
  const geometry = new rapier.World({ x: 0, y: 0, z: 0 });
  const cook = (hulls: number[][]) => hulls.map(h => polytope(geometry, h));
  const fixed = solids.map(s => place(cook(s.hulls), [0, 0, 0, 0, 0, 0, 1]));
  const moving = bodies.map(({ body, hulls }) => {
    const parts = cook(hulls);
    const p = body.translation(), q = body.rotation();
    const pose: Pose = [p.x / cm, p.y / cm, p.z / cm, q.x, q.y, q.z, q.w];
    return { body, parts, pose, shape: place(parts, pose), inverseMass: 0 };
  });
  geometry.free();
  const axis = new Vector3(), up = new Vector3(0, 1, 0);

  function translate(shape: Shape, shift: Vector3) {
    shape.bounds.translate(shift);
    for (const part of shape.hulls) {
      part.bounds.translate(shift);
      for (const v of part.vertices) v.add(shift);
    }
  }
  function move(entry: typeof moving[number], direction: Vector3, distance: number) {
    const shift = direction.clone().multiplyScalar(distance);
    translate(entry.shape, shift);
    entry.pose[0] += shift.x;
    entry.pose[1] += shift.y;
    entry.pose[2] += shift.z;
    entry.body.setTranslation({ x: entry.pose[0] * cm, y: entry.pose[1] * cm, z: entry.pose[2] * cm }, false);
  }
  return (slop: number) => {
    let changed = false;
    for (const entry of moving) {
      const p = entry.body.translation(), q = entry.body.rotation();
      const pose: Pose = [p.x / cm, p.y / cm, p.z / cm, q.x, q.y, q.z, q.w];
      entry.inverseMass = entry.body.isDynamic() ? entry.body.invMass() : 0;
      if (pose.every((v, i) => v === entry.pose[i])) continue;
      entry.pose = pose;
      entry.shape = place(entry.parts, pose);
      changed = true;
    }
    if (!changed) return;
    for (let iteration = 0; iteration < 24; iteration++) {
      let worst = 0;
      for (const [i, a] of moving.entries()) {
        if (a.inverseMass) {
          const floor = -a.shape.bounds.min.y;
          if (floor > slop) move(a, up, floor - slop * 0.92);
          for (const solid of fixed) {
            const d = depth(a.shape, solid, axis);
            if (d > slop) move(a, axis, d - slop * 0.92);
            worst = Math.max(worst, d);
          }
          worst = Math.max(worst, floor);
        }
        for (let j = i + 1; j < moving.length; j++) {
          const b = moving[j], total = a.inverseMass + b.inverseMass;
          if (!total) continue;
          const d = depth(a.shape, b.shape, axis);
          if (d <= slop) continue;
          const delta = d - slop * 0.92;
          const down = axis.y < 0 ? a : b, up = axis.y < 0 ? b : a;
          let toDown = delta * down.inverseMass / total;
          // The plane supplies the opposing reaction when the lighter object
          // is sandwiched between a falling timber and the ground.
          if (up.inverseMass && Math.abs(axis.y) > 1e-6) {
            toDown = Math.min(toDown, Math.max(0, down.shape.bounds.min.y + slop * 0.92) / Math.abs(axis.y));
          }
          const toA = down === a ? toDown : delta - toDown;
          if (a.inverseMass && toA) move(a, axis, toA);
          if (b.inverseMass && delta > toA) move(b, axis, -(delta - toA));
          worst = Math.max(worst, d);
        }
      }
      if (worst <= slop) break;
    }
  };
}
