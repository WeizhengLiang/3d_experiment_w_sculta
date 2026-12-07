import { expect, it } from 'vitest';
import { BoxWorld, loadRapier } from '../../../src/physics/world';
import type { BoxSpec, Pose } from '../../../src/physics/track';

const chip: BoxSpec = { id: 'chip', halfExtents: [0.05, 0.05, 0.05], innerFaces: [] };
const pose = (x: number, y: number): Pose => [x, y, 0, 0, 0, 0, 1];
const calm = { sample: () => [0, 0, 0] as [number, number, number] };

it('lets a later gust move a recorded box that settled before the gust arrived', async () => {
  const world = new BoxWorld(await loadRapier());
  try {
    world.addRecorded(chip, pose(0, 0.05), 'clay');
    world.release(chip.id);
    for (let i = 0; i < 180; i++) world.step(calm);
    for (let i = 0; i < 30; i++) world.step({ sample: () => [20, 0, 0] });
    expect(world.pose(chip.id)![0]).toBeGreaterThan(1);
  } finally {
    world.dispose();
  }
});

it.each([0, 0.8])('at wind %s keeps 300 live slots and freezes the oldest settled chip', async windX => {
  const world = new BoxWorld(await loadRapier());
  try {
    for (let i = 0; i < 300; ++i) {
      expect(world.addDebris({ ...chip, id: 'p' + i }, pose(i * 0.15, i === 0 ? 1000 : 0.07), 'salt')).toBe(true);
    }
    expect(world.addDebris(chip, pose(0, 5), 'salt')).toBe(false);
    for (let i = 0; i < 180; ++i) world.step({ sample: () => [windX, 0, 0] });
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
    for (let i = 0; i < 100; ++i) hits.push(...world.step(calm));
    expect(hits.some(e => e.objectId === 'chip' && e.material === 'metal' && e.speed > 5)).toBe(true);
  } finally {
    world.dispose();
  }
});
