import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Vector3 } from 'three';
import type { z } from 'zod';
import type { CollapseTrack, Pose } from '../../src/physics/track';
import { depth, place, polytope } from './contact';
import type { sceneSchema } from './scene';

const up = new Vector3(0, 1, 0);

/** Split-impulse position solve for residual contacts in the sleeping pile.
 * The recorder first finds a common interval of identical poses. Correct only
 * that interval, using the ground and the same cooked hulls as the dynamic solve. */
export function settle(track: CollapseTrack, scene: z.infer<typeof sceneSchema>, world: rapier.World) {
  const pieces = track.breaks.flatMap(g => g.pieces);
  const held = Math.min(...pieces.map(p => {
    const last = p.frames.at(-1)!;
    return p.frames.length - 1 - p.frames.findLastIndex(f => f.some((x, i) => x !== last[i]));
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
    const first = piece.frames.length - held;
    for (let i = first; i < piece.frames.length; i++) {
      const t = Math.min(1, 2 * (i - first) / held);
      const fraction = t * t * (3 - 2 * t);
      const pose: Pose = [...piece.frames[i]];
      pose[0] += fraction * shift.x;
      pose[1] += fraction * shift.y;
      pose[2] += fraction * shift.z;
      piece.frames[i] = pose;
    }
  }
}
