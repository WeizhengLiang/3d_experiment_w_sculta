import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Quaternion, Vector3 } from 'three';
import type { z } from 'zod';
import type { CollapseTrack, Pose } from '../../src/physics/track';
import { depth, place, polytope } from './contact';
import type { sceneSchema } from './scene';

const up = new Vector3(0, 1, 0);

/** Split-impulse position solve for residual contacts in the sleeping pile.
 * The recorder first finds a common interval of sub-2 mm motion. Correct only
 * that interval, using the ground and the same cooked hulls as the dynamic solve. */
export function settle(track: CollapseTrack, scene: z.infer<typeof sceneSchema>, world: rapier.World) {
  const pieces = track.breaks.flatMap(g => g.pieces);
  const held = Math.min(...pieces.map(p => {
    const last = p.frames.at(-1)!;
    const radius = Math.hypot(...p.halfExtents);
    const end = new Quaternion().fromArray(last, 3).normalize();
    const q = new Quaternion();
    // Translation plus the chord swept at the bounding radius bounds how far
    // any rendered vertex moved, even if the centre of a long beam is still.
    for (let i = p.frames.length - 1; i >= 0; i--) {
      const f = p.frames[i];
      const travel = Math.hypot(f[0] - last[0], f[1] - last[1], f[2] - last[2]);
      const angle = end.angleTo(q.fromArray(f, 3).normalize());
      if (travel + 2 * radius * Math.sin(angle / 2) > 0.002) return p.frames.length - 1 - i;
    }
    return p.frames.length;
  }));
  if (held < track.fps) return;
  const input = new Map(scene.breaks.flatMap(g => g.pieces).map(p => [p.id, p]));
  const fixed = scene.solids.map(s => place(s.hulls.map(h => polytope(world, h)), [0, 0, 0, 0, 0, 0, 1]));
  const bodies = pieces.map(piece => {
    const parts = input.get(piece.id)!.hulls.map(h => polytope(world, h));
    return { piece, shape: place(parts, piece.frames.at(-1)!), shift: new Vector3(),
      inverseVolume: 1 / parts.reduce((sum, h) => sum + h.volume, 0) };
  });
  function move(body: typeof bodies[number], normal: Vector3, distance: number) {
    if (!distance) return;
    const v = normal.clone().multiplyScalar(distance);
    body.shift.add(v);
    body.shape.bounds.translate(v);
    for (const part of body.shape.hulls) {
      part.bounds.translate(v);
      for (const vertex of part.vertices) vertex.add(v);
    }
  }
  const axis = new Vector3();
  const slop = 0.0004;
  for (let iteration = 0; iteration < 500; iteration++) {
    let worst = 0;
    for (const [i, a] of bodies.entries()) {
      const ground = -a.shape.bounds.min.y;
      if (ground > slop) move(a, up, ground);
      worst = Math.max(worst, ground);
      for (const solid of fixed) {
        const d = depth(a.shape, solid, axis);
        if (d > slop) move(a, axis, d);
        worst = Math.max(worst, d);
      }
      for (const b of bodies.slice(i + 1)) {
        const d = depth(a.shape, b.shape, axis);
        if (d <= slop) continue;
        worst = Math.max(worst, d);
        // Transfer the separation to the upper body when the lower body is
        // already bearing on the floor.
        const wa = axis.y < -0.2 && a.shape.bounds.min.y < 0.001 ? 0 : a.inverseVolume;
        const wb = axis.y > 0.2 && b.shape.bounds.min.y < 0.001 ? 0 : b.inverseVolume;
        const share = wa / (wa + wb);
        move(a, axis, share * d);
        move(b, axis, (share - 1) * d);
      }
    }
    if (worst <= slop) break;
  }
  // Ease the small corrections over the first half of the common rest interval.
  for (const { piece, shift } of bodies) {
    const last = piece.frames.at(-1)!;
    const resting: Pose = [last[0] + shift.x, last[1] + shift.y, last[2] + shift.z, last[3], last[4], last[5], last[6]];
    const end = new Quaternion().fromArray(last, 3);
    const q = new Quaternion();
    const first = piece.frames.length - held;
    for (let i = first; i < piece.frames.length; i++) {
      const t = Math.min(1, 2 * (i - first) / held);
      const fraction = t * t * (3 - 2 * t);
      if (t === 1) {
        piece.frames[i] = resting;
      } else if (t > 0) {
        const pose: Pose = [...piece.frames[i]];
        for (let axis = 0; axis < 3; axis++) pose[axis] += fraction * (resting[axis] - pose[axis]);
        q.fromArray(pose, 3).slerp(end, fraction).toArray(pose, 3);
        piece.frames[i] = pose;
      }
    }
  }
}
