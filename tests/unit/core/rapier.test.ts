import { expect, it } from 'vitest';

it('Rapier produces identical positions across three colliding box-stack runs', async () => {
  const { default: RAPIER } = await import('@dimforge/rapier3d-deterministic-compat');
  await RAPIER.init();
  function drop() {
    const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
    try {
      world.timestep = 1 / 60;
      const ground = world.createCollider(RAPIER.ColliderDesc.cuboid(5, 0.5, 5).setTranslation(0, -0.5, 0));
      const boxes = [2, 4, 6].map(y => {
        const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(0, y, 0));
        return world.createCollider(RAPIER.ColliderDesc.cuboid(0.5, 0.5, 0.5), body);
      });
      const positions = Array.from({ length: 180 }, () => {
        world.step();
        return boxes.map(box => {
          const { x, y, z } = box.translation();
          return [x, y, z];
        });
      });
      const supports = [ground, ...boxes];
      boxes.forEach((box, index) => {
        let contacts = 0;
        world.contactPair(supports[index], box, manifold => { contacts += manifold.numContacts(); });
        expect(contacts).toBeGreaterThan(0);
      });
      return positions;
    } finally {
      world.free();
    }
  }
  const first = drop();
  expect(drop()).toEqual(first);
  expect(drop()).toEqual(first);
  first.at(-1)!.forEach(([, y], index) => expect(y).toBeCloseTo(index + 0.5, 1));
});
