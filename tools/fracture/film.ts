import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Box3, Quaternion, Vector3, type Object3D } from 'three';
import type { CollapseTrack, Pose } from '../../src/physics/track';
import { depth, place, polytope } from './contact';
import { localVertices } from './mesh';
import { sceneSchema } from './scene';
import { verticesAt } from './story';

function maximum() {
  return { value: 0, frame: 0, subject: '' };
}
function observe(stat: ReturnType<typeof maximum>, value: number, frame: number, subject: string) {
  if (value > stat.value) Object.assign(stat, { value, frame, subject });
}

/** Measure the world poses as rendered, including held poses before release. */
export async function film(track: CollapseTrack, input: unknown, meshes: Object3D) {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  const cook = (hulls: number[][]) => hulls.map(h => polytope(world, h));
  const arrivals = new Map(scene.breaks.filter(g => g.arrives).map(g => [g.objectId, g.breakFrame]));
  const pieces = track.breaks.flatMap(g => g.pieces.map(p => {
    const body = scene.breaks.flatMap(b => b.pieces).find(b => b.id === p.id)!;
    const vertices = localVertices(meshes.getObjectByName(p.id)!);
    const parts = cook(body.hulls);
    return { id: p.id, parts, vertices, piece: p, presentFrom: arrivals.get(g.objectId) ?? 0,
      release: g.breakFrame, pose: p.frames[0],
      shape: place(parts, p.frames[0]), meshBounds: new Box3().setFromPoints(verticesAt(vertices, p.frames[0])),
      supported: [] as { pose: Pose; travelled: number }[], travelled: 0, quiet: 0, groundRun: 0 };
  }));
  const fixed = scene.solids.map(s => ({ id: s.id, presentFrom: 0, shape: place(cook(s.hulls), [0, 0, 0, 0, 0, 0, 1]) }));
  world.free();
  const pairs = pieces.flatMap((a, i) => [...pieces.slice(i + 1), ...fixed].map(b =>
    ({ a, b, prevA: a.shape, prevB: b.shape, penetration: depth(a.shape, b.shape), run: 0 })));
  const ground = maximum(), pair = maximum(), groundRun = maximum(), pairRun = maximum(), spin = maximum();
  const allSpin = maximum(), slide = maximum();
  const alternations: { frame: number; id: string }[] = [];
  const wakes: { id: string; frame: number; speed: number; angular: number }[] = [];
  const finalBounds = new Box3();
  const orientation = (pose: Pose) => new Quaternion().fromArray(pose, 3).normalize();
  for (let frame = 0; frame < track.frameCount; frame++) {
    for (const p of pieces) {
      if (frame < p.presentFrom) continue;
      const pose = p.piece.frames[Math.max(0, frame - p.release)], old = p.pose;
      let speed = 0, angular = 0;
      const changed = pose.some((v, i) => v !== old[i]);
      if (changed) {
        speed = Math.hypot(pose[0] - old[0], pose[1] - old[1], pose[2] - old[2]) * track.fps;
        angular = orientation(old).angleTo(orientation(pose)) * track.fps;
        p.shape = place(p.parts, pose);
        p.meshBounds.setFromPoints(verticesAt(p.vertices, pose));
        p.pose = pose;
      }
      if (frame > p.release) {
        if (speed < 0.02 && angular < 0.5) p.quiet++;
        else {
          if (p.quiet >= 30) wakes.push({ id: p.id, frame, speed, angular });
          p.quiet = 0;
        }
      }
      const penetration = -p.meshBounds.min.y;
      if (penetration >= -0.002) observe(spin, angular, frame, p.id);
      observe(allSpin, angular, frame, p.id);
      const offset = frame - p.release;
      if (offset >= 3 && angular > 0) {
        const [a, b, c, d] = p.piece.frames.slice(offset - 3, offset + 1).map(orientation);
        // Four samples distinguish ABAB from a single reversal on impact.
        const amplitude = Math.min(a.angleTo(b), c.angleTo(d));
        if (amplitude > Math.PI / 1800 && Math.max(a.angleTo(c), b.angleTo(d)) < 0.15 * amplitude) {
          alternations.push({ frame, id: p.id });
        }
      }
      if (frame === p.release || changed) {
        // The two-millimetre contact band includes solver slop at supporting faces.
        const delta = new Vector3(pose[0] - old[0], pose[1] - old[1], pose[2] - old[2]);
        let tangential = penetration >= -0.002 ? Math.hypot(delta.x, delta.z) : -1;
        const normal = new Vector3();
        for (const solid of fixed) {
          if (depth(p.shape, solid.shape, 0.002, normal) > 0) {
            const normalTravel = delta.dot(normal);
            tangential = Math.max(tangential, Math.sqrt(Math.max(0, delta.lengthSq() - normalTravel ** 2)));
          }
        }
        if (tangential >= 0) {
          const q = orientation(pose);
          if (p.supported.length) p.travelled += tangential;
          p.supported = p.supported.filter(start => q.angleTo(orientation(start.pose)) < Math.PI / 12);
          const first = p.supported[0];
          if (first) observe(slide, p.travelled - first.travelled, frame, p.id);
          if (!first || speed > 0) p.supported.push({ pose, travelled: p.travelled });
        } else p.supported.length = 0;
      }
      observe(ground, penetration, frame, p.id);
      p.groundRun = penetration > 0.005 ? p.groundRun + 1 : 0;
      observe(groundRun, p.groundRun, frame, p.id);
      if (frame === track.frameCount - 1) finalBounds.union(p.meshBounds);
    }
    for (const contact of pairs) {
      const { a, b } = contact;
      if (frame < a.presentFrom || frame < b.presentFrom) continue;
      if (contact.prevA !== a.shape || contact.prevB !== b.shape) {
        contact.penetration = depth(a.shape, b.shape);
        contact.prevA = a.shape;
        contact.prevB = b.shape;
      }
      if (contact.penetration > pair.value) observe(pair, contact.penetration, frame, a.id + ' / ' + b.id);
      contact.run = contact.penetration > 0.005 ? contact.run + 1 : 0;
      if (contact.run > pairRun.value) observe(pairRun, contact.run, frame, a.id + ' / ' + b.id);
    }
  }
  return { ground, pair, groundRun, pairRun, spin, allSpin, slide, alternations, wakes, finalBounds,
    unsettled: pieces.filter(p => p.quiet < 30).map(p => p.id) };
}
