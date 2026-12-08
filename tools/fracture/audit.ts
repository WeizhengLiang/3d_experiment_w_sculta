import { Vector3 } from 'three';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { sceneSchema } from './scene';
import { polytope, place, depth } from './contact';
import type { CollapseTrack } from '../../src/physics/track.ts';

/** Query the same compound hulls as the bake at the player's absolute sample. */
export async function contacts(track: CollapseTrack, input: unknown, frames: number[]) {
  await rapier.init();
  const scene = sceneSchema.parse(input);
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    const fixed = scene.solids.map(s => ({ id: s.id,
      shape: place(s.hulls.map(h => polytope(world, h)), [0, 0, 0, 0, 0, 0, 1]) }));
    const arrivals = new Map(scene.breaks.filter(g => g.arrives).flatMap(g => g.pieces.map(p => [p.id, g.breakFrame] as const)));
    const inputs = new Map(scene.breaks.flatMap(g => g.pieces).map(p => [p.id, p]));
    const bodies = track.breaks.flatMap(group => group.pieces.map(piece => ({
      id: piece.id, piece, release: group.breakFrame, hulls: inputs.get(piece.id)!.hulls.map(h => polytope(world, h)),
    })));
    return frames.map(frame => {
      const moving = bodies.map((body, index) => ({ id: body.id, index,
        shape: place(body.hulls, body.piece.frames[Math.max(0, frame - body.release)]) }));
      const rows = moving.map(p => ({ id: p.id, ground: 0, piece: 0, neighbour: '', solid: 0, obstacle: '' }));
      let maxDepth = 0, pair = '', pairs = 0;
      for (const [i, a] of moving.entries()) {
        if (frame < (arrivals.get(a.id) ?? 0)) continue;
        rows[i].ground = Math.max(0, -a.shape.bounds.min.y);
        pairs++;
        if (rows[i].ground > maxDepth) { maxDepth = rows[i].ground; pair = a.id + ' / ground'; }
        for (const b of [...fixed, ...moving.slice(i + 1)]) {
          if (frame < (arrivals.get(b.id) ?? 0)) continue;
          pairs++;
          const d = depth(a.shape, b.shape);
          if (d > maxDepth) { maxDepth = d; pair = a.id + ' / ' + b.id; }
          if ('index' in b && typeof b.index === 'number') {
            if (d > rows[i].piece) { rows[i].piece = d; rows[i].neighbour = b.id; }
            if (d > rows[b.index].piece) { rows[b.index].piece = d; rows[b.index].neighbour = a.id; }
          } else if (d > rows[i].solid) { rows[i].solid = d; rows[i].obstacle = b.id; }
        }
      }
      return { frame, pairs, maxDepth, pair, rows };
    });
  } finally { world.free(); }
}

export function releaseContacts(track: CollapseTrack, input: unknown) {
  return contacts(track, input, [...new Set(track.breaks.map(g => g.breakFrame))].sort((a, b) => a - b));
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

/** Include the rim, spokes, hub and handle. The plate can pass through the open sectors. */
export async function wheelContacts(track: CollapseTrack, input: unknown) {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    const wheel = scene.solids.filter(s => ['rim', 'spokeA', 'spokeB', 'spokeC', 'hub', 'grip'].includes(s.id))
      .map(s => place(s.hulls.map(h => polytope(world, h)), [0, 0, 0, 0, 0, 0, 1]));
    const roof = scene.breaks.find(g => g.objectId === 'roof')!;
    const group = track.breaks.find(g => g.objectId === 'roof')!;
    return roof.pieces.map(piece => {
      const hulls = piece.hulls.map(h => polytope(world, h));
      const samples = group.pieces.find(p => p.id === piece.id)!.frames;
      let maxDepth = 0;
      for (const [i, pose] of samples.entries()) {
        if (i && pose.every((v, j) => v === samples[i - 1][j])) continue;
        const panel = place(hulls, pose);
        for (const part of wheel) maxDepth = Math.max(maxDepth, depth(panel, part));
      }
      return { id: piece.id, maxDepth };
    });
  } finally { world.free(); }
}
