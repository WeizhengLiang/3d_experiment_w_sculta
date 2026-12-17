import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, it, vi } from 'vitest';
import { loadRapier } from '../../../src/physics/world';

// Keep this test first: Rapier instantiates its WebAssembly only once per process.
it('Node runs the same Rapier WebAssembly that browsers download', async () => {
  const instantiate = vi.spyOn(WebAssembly, 'instantiate');
  try {
    await loadRapier();
    expect(instantiate).toHaveBeenCalledOnce();
    const [source] = instantiate.mock.calls[0]!;
    const browserFile = createRequire(import.meta.url).resolve('@dimforge/rapier3d-deterministic/rapier_wasm3d_bg.wasm');
    const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');
    expect(digest(new Uint8Array(source as ArrayBuffer))).toBe(digest(readFileSync(browserFile)));
  } finally {
    instantiate.mockRestore();
  }
});

it('Rapier produces identical positions across three colliding box-stack runs', async () => {
  const RAPIER = await loadRapier();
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
