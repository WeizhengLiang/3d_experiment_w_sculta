import { existsSync, readFileSync } from 'node:fs';
import { BoxGeometry, Group, Mesh } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
import { boardTop } from '../../../tools/fracture/board';
import { film } from '../../../tools/fracture/film';
import { loadScene } from '../../../tools/fracture/mesh';

// Cases 2 and 3 meet the same whole-film motion bar as case 1 (tests/unit/fracture/film.test.ts, issue #57).
const cases = [
  { number: 2, pieces: ['caravan-cart', 'market-stall', 'storm-sand'] },
  { number: 3, pieces: ['beacon-tower'] },
] as const;

for (const { number, pieces } of cases) {
  describe('case ' + number + ' film', () => {
    const track = collapseTrackSchema.parse(JSON.parse(readFileSync(`public/assets/tracks/case${number}.json`, 'utf8')));
    let result: Awaited<ReturnType<typeof film>>;
    beforeAll(async () => {
      const meshes = new Group();
      for (const name of pieces) meshes.add(await loadScene(`public/assets/pieces/${name}.glb`));
      result = await film(track, JSON.parse(readFileSync(`assets/bake/case${number}.json`, 'utf8')), meshes);
    }, 300_000);

    it('keeps the rendered meshes above the floor throughout the film', () => {
      expect(result.ground.value, JSON.stringify(result.ground)).toBeLessThanOrEqual(0.010);
      expect(result.groundRun.value, JSON.stringify(result.groundRun)).toBeLessThanOrEqual(3);
    });

    it('limits transient and sustained penetration of every pair of hulls', () => {
      expect.soft(result.pair.value, JSON.stringify(result.pair)).toBeLessThanOrEqual(0.010);
      expect.soft(result.pairRun.value, JSON.stringify(result.pairRun)).toBeLessThanOrEqual(3);
    });

    it('limits spin in flight and on the ground and never alternates between two poses', () => {
      expect.soft(result.spin.value, JSON.stringify(result.spin)).toBeLessThanOrEqual(20);
      expect.soft(result.allSpin.value, JSON.stringify(result.allSpin)).toBeLessThanOrEqual(30);
      expect.soft(result.alternations).toEqual([]);
    });

    it('limits travel along the ground and fixed solids to 0.5 m within 15 degrees of orientation', () => {
      expect(result.slide.value, JSON.stringify(result.slide)).toBeLessThanOrEqual(0.5);
    });

    if (number === 3) {
      const manifest = 'content/dioramas/beacon-tower.json';
      it.skipIf(!existsSync(manifest))('keeps the entire settled tower pile on the salt surface', () => {
        const top = boardTop(JSON.parse(readFileSync(manifest, 'utf8')));
        for (const axis of ['x', 'z'] as const) {
          expect(result.finalBounds.min[axis]).toBeGreaterThanOrEqual(top.min[axis]);
          expect(result.finalBounds.max[axis]).toBeLessThanOrEqual(top.max[axis]);
        }
      });
    }

    it('settles every piece and records only audible impacts', () => {
      expect(result.unsettled).toEqual([]);
      expect(Math.min(...track.impacts.map(i => i.speed))).toBeGreaterThanOrEqual(0.3);
    });
  });
}

it('measures planted pieces from the start and airborne deposits from the frame they enter the scene', async () => {
  const hull = [-0.1, 0.1].flatMap(x => [-0.1, 0.1].flatMap(y => [-0.1, 0.1].flatMap(z => [x, y, z])));
  const pose = (x: number) => [x, 1, 0, 0, 0, 0, 1];
  const piece = (id: string, xs: number[]) => ({
    id, halfExtents: [0.1, 0.1, 0.1], innerFaces: [], frames: xs.map(pose), pose: pose(xs[0]), hulls: [hull],
  });
  const breaks = [
    { objectId: 'frame', breakFrame: 0, material: 'wood', kind: 'snap', pieces: [piece('board', [0, 1, 0.15])] },
    { objectId: 'deposit', breakFrame: 2, material: 'salt', kind: 'snap', pieces: [piece('sand', [0])] },
  ];
  const track = collapseTrackSchema.parse({ version: 1, fps: 60, frameCount: 3, breaks, impacts: [] });
  const meshes = new Group();
  for (const id of ['board', 'sand']) {
    const mesh = new Mesh(new BoxGeometry(0.2, 0.2, 0.2));
    mesh.name = id;
    meshes.add(mesh);
  }
  for (const arrives of [true, false]) {
    const deposit = { ...breaks[1], arrives, pieces: [{ ...breaks[1].pieces[0], anchored: !arrives }] };
    const scene = { frameCount: 3, solids: [], wind: { seed: 'calm', direction: [1, 0, 0],
      intensity: 0, startFrame: 0, endFrame: 0 }, breaks: [breaks[0], deposit] };
    const { pair } = await film(track, scene, meshes);
    expect(pair.frame).toBe(arrives ? 2 : 0);
    expect(pair.value).toBeCloseTo(arrives ? 0.05 : 0.2, 5);
  }
});
