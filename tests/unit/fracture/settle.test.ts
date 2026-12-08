import rapier from '@dimforge/rapier3d-deterministic-compat';
import { expect, it } from 'vitest';
import type { CollapseTrack, Pose } from '../../../src/physics/track';
import { sceneSchema } from '../../../tools/fracture/scene';
import { settle } from '../../../tools/fracture/settle';

it('resolves a quiet contact despite submillimetre solver jitter and preserves a rotating shard', async () => {
  await rapier.init();
  const world = new rapier.World({ x: 0, y: 0, z: 0 });
  try {
    const hull = [-1, 1].flatMap(x => [-0.1, 0.1].flatMap(y => [-0.1, 0.1].flatMap(z => [x, y, z])));
    const scene = sceneSchema.parse({
      frameCount: 120, wind: { seed: '', direction: [1, 0, 0], intensity: 0, startFrame: 0, endFrame: 1 }, solids: [],
      breaks: [{ objectId: 'beam', material: 'wood', kind: 'snap', breakFrame: 0, pieces: [{
        id: 'beam-01', pose: [0, 0.097, 0, 0, 0, 0, 1], halfExtents: [1, 0.1, 0.1], innerFaces: [], hulls: [hull],
      }] }],
    });
    const [group] = scene.breaks;
    for (const turning of [false, true]) {
      const frames = Array.from({ length: 120 }, (_, i): Pose => {
        const halfAngle = turning ? i * 0.001 : 0;
        return [0, 0.097 + (i % 2) * 0.0002, 0, 0, Math.sin(halfAngle), 0, Math.cos(halfAngle)];
      });
      const before = structuredClone(frames);
      const track: CollapseTrack = { version: 1, fps: 60, frameCount: frames.length,
        breaks: [{ ...group, pieces: [{ ...group.pieces[0], frames }] }], impacts: [] };
      settle(track, scene, world);
      if (turning) {
        expect(frames).toEqual(before);
      } else {
        expect(frames[0]).toEqual(before[0]);
        expect(frames.at(-1)![1]).toBeCloseTo(0.1, 5);
        expect(frames.at(-1)).toEqual(frames.at(-12));
      }
    }
  } finally { world.free(); }
});
