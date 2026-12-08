import { Quaternion, Vector3 } from 'three';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import type { CollapseTrack } from '../../src/physics/track.ts';

/** Match the recorder: pieces awaiting release are fixed at sample zero. */
export async function releaseContacts(track: CollapseTrack) {
  await rapier.init();
  const pieces = track.breaks.flatMap(group => group.pieces.map(piece => ({
    ...piece, release: group.breakFrame, shape: new rapier.Cuboid(...piece.halfExtents),
  })));
  const ground = { id: 'ground', shape: new rapier.HalfSpace(new Vector3(0, 1, 0)),
    position: new Vector3(), rotation: new Quaternion() };
  const releases = Array.from(new Set(pieces.map(p => p.release))).sort((a, b) => a - b);
  return releases.map(frame => {
    const boxes = pieces.map(piece => {
      const pose = piece.frames[Math.max(0, frame - piece.release)];
      return { id: piece.id, shape: piece.shape, position: new Vector3().fromArray(pose),
        rotation: new Quaternion().fromArray(pose, 3).normalize() };
    });
    const colliders = [ground, ...boxes];
    let maxDepth = 0, pair = '', pairs = 0;
    for (const [i, a] of colliders.entries()) {
      for (const b of colliders.slice(i + 1)) {
        pairs++;
        const hit = a.shape.contactShape(a.position, a.rotation, b.shape, b.position, b.rotation, 0);
        if (hit && -hit.distance > maxDepth) {
          maxDepth = -hit.distance;
          pair = a.id + ' / ' + b.id;
        }
      }
    }
    return { frame, pairs, maxDepth, pair };
  });
}

export function motion(track: CollapseTrack, direction: number[]) {
  const wind = new Vector3().fromArray(direction).normalize();
  return track.breaks.flatMap(group => group.pieces.map(piece => {
    if (piece.frames.length < 4) throw new Error('Missing three release steps for ' + piece.id);
    const positions = piece.frames.slice(0, 4).map(pose => new Vector3().fromArray(pose));
    const end = new Vector3().fromArray(piece.frames.at(-1)!);
    const excess = positions.slice(1).map((position, i) =>
      position.distanceTo(positions[i]) * track.fps - 9.81 * (i + 0.5) / track.fps);
    return { id: piece.id, drift: end.sub(positions[0]).dot(wind), excess: Math.max(...excess) };
  }));
}
