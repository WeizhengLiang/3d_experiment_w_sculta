import { expect, it } from 'vitest';
import { BoxWorld, loadRapier } from '../../../src/physics/world';
import type { BoxSpec, Pose } from '../../../src/physics/track';

const chip: BoxSpec = { id: 'chip', halfExtents: [0.05, 0.05, 0.05], innerFaces: [] };
const pose = (x: number, y: number): Pose => [x, y, 0, 0, 0, 0, 1];
const calm = { sample: () => [0, 0, 0] as [number, number, number] };

it('keeps 300 live slots, preserves moving bodies, then evicts the oldest sleeping chip', async () => {
  const world = new BoxWorld(await loadRapier());
  try {
    for (let i = 0; i < 300; ++i) {
      expect(world.addDebris({ ...chip, id: 'p' + i }, pose(i * 0.15, i === 0 ? 1000 : 0.07), 'salt')).toBe(true);
    }
    expect(world.addDebris(chip, pose(0, 5), 'salt')).toBe(false);
    for (let i = 0; i < 180; ++i) world.step(calm, () => {});
    expect(world.addDebris(chip, pose(0, 5), 'salt')).toBe(true);
    expect(world.size).toBe(300);
    expect(world.pose('p0')).toBeDefined();
    expect(world.pose('p1')).toBeUndefined();
    expect(world.pose('p2')).toBeDefined();
  } finally {
    world.dispose();
  }
});

it('reports the incoming contact speed and material when a chip hits the ground', async () => {
  const world = new BoxWorld(await loadRapier());
  try {
    world.addDebris(chip, pose(0, 2), 'metal');
    const hits: { objectId: string; speed: number; material: string }[] = [];
    for (let i = 0; i < 100; ++i) world.step(calm, event => hits.push(event));
    expect(hits.some(e => e.objectId === 'chip' && e.material === 'metal' && e.speed > 5)).toBe(true);
  } finally {
    world.dispose();
  }
});
