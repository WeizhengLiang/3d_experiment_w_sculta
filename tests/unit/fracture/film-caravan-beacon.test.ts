import { readFileSync } from 'node:fs';
import { Group } from 'three';
import { beforeAll, describe, expect, it } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';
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

    it('settles every piece and records only audible impacts', () => {
      expect(result.unsettled).toEqual([]);
      expect(Math.min(...track.impacts.map(i => i.speed))).toBeGreaterThanOrEqual(0.3);
    });
  });
}
