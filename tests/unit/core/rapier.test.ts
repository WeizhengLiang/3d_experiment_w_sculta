import { expect, it } from 'vitest';

it('Rapier produces identical falling-box positions across two 120-frame runs', async () => {
  const { default: RAPIER } = await import('@dimforge/rapier3d-deterministic-compat');
  await RAPIER.init();
  function drop() {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      world.timestep = 1 / 60;
      const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, 5, 0));
      world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
      return Array.from({ length: 120 }, () => {
        world.step();
        const { x, y, z } = body.translation();
        return [x, y, z];
      });
    } finally {
      world.free();
    }
  }
  const first = drop();
  expect(drop()).toEqual(first);
  expect(first[119][1]).toBeLessThan(first[0][1]);
  console.info('Rapier: 120/120 positions identical. Final xyz:', first[119]);
});
