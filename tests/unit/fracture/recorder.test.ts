import { afterEach, expect, it, vi } from 'vitest';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { ServiceRegistry } from '../../../src/core/system';
import { StormWind } from '../../../src/world/wind';
import { record } from '../../../tools/fracture/record.js';
import { cm } from '../../../tools/fracture/colliders';
import { Vector3 } from 'three';

afterEach(() => { vi.restoreAllMocks(); });

const box = [-1, 1].flatMap(x => [-1, 1].flatMap(y => [-1, 1].flatMap(z => [x * 0.4, y * 0.08, z * 0.5])));
function falling(name: string, x: number) {
  return { objectId: name, breakFrame: 0, material: 'metal', kind: 'cut', pieces: [{
    id: name + '-01', pose: [x, 3, 0, 0, 0, 0, 1], hulls: [box], halfExtents: [0.4, 0.08, 0.5], innerFaces: [],
  }] };
}

it('gives geometrically identical recordings when group and piece IDs change', async () => {
  const bake = (name: string, beam: string) => record({ frameCount: 100, solids: [],
    wind: { seed: 'pump-house', direction: [1, 0, 0], intensity: 1, startFrame: 0, endFrame: 70 },
    breaks: [falling(name, 0), falling(beam, 4)] });
  const named = await bake('roof', 'mainBeam'), renamed = await bake('panel', 'timber');
  expect(renamed.breaks.map(g => g.pieces[0].frames)).toEqual(named.breaks.map(g => g.pieces[0].frames));
});

it('samples the registered game wind at the current pose before every loaded substep', async () => {
  const get = vi.spyOn(ServiceRegistry.prototype, 'get');
  const samples = vi.spyOn(StormWind.prototype, 'sample');
  const steps = vi.spyOn(rapier.World.prototype, 'step');
  const apply = rapier.RigidBody.prototype.applyImpulseAtPoint;
  const angles: number[] = [];
  vi.spyOn(rapier.RigidBody.prototype, 'applyImpulseAtPoint').mockImplementation(function (this: rapier.RigidBody, impulse, point, wake) {
    const v = this.velocityAtPoint(point);
    const wind = samples.mock.results.at(-1)?.value;
    if (!wind) throw new Error('Applied wind before sampling the field');
    const relative = new Vector3(...wind).sub(new Vector3(v.x, v.y, v.z).divideScalar(cm));
    angles.push(relative.angleTo(new Vector3().copy(impulse)));
    apply.call(this, impulse, point, wake);
  });
  await record({ frameCount: 5, solids: [], wind: {
    seed: 'pump-house', direction: [1, 0, 0], intensity: 1, startFrame: 0, endFrame: 5,
  }, breaks: [falling('sample', 0)] });
  expect.soft(get).toHaveBeenCalledWith('wind');
  expect.soft(samples.mock.contexts[0]).toBe(get.mock.results.find((_, i) => get.mock.calls[i][0] === 'wind')?.value);
  expect.soft(samples.mock.calls.length).toBe(steps.mock.calls.length);
  expect.soft(angles).toHaveLength(steps.mock.calls.length);
  expect.soft(Math.max(...angles)).toBeLessThan(1e-6);
  expect(new Set(samples.mock.calls.map(([p]) => p[1])).size).toBe(steps.mock.calls.length);
  for (const [i, call] of samples.mock.invocationCallOrder.entries()) {
    expect(call).toBeGreaterThan(steps.mock.invocationCallOrder[i - 1] ?? 0);
    expect(call).toBeLessThan(steps.mock.invocationCallOrder[i]);
  }
});

it('drops 2.84 m in still air and keeps the same low damping when sand arrives', async () => {
  const step = rapier.World.prototype.step;
  const steps = vi.spyOn(rapier.World.prototype, 'step');
  const damping = new Set<string>();
  steps.mockImplementation(function (this: rapier.World, ...args) {
    this.forEachRigidBody(body => damping.add(JSON.stringify([body.linearDamping(), body.angularDamping()])));
    step.apply(this, args);
  });
  const plate = falling('drop', 0);
  plate.pieces[0].pose[1] = 2.84 + 0.08;
  const stub = falling('block', 4);
  stub.pieces[0].halfExtents = [0.1, 0.1, 0.1];
  stub.pieces[0].hulls = [box.map((v, i) => Math.sign(v) * stub.pieces[0].halfExtents[i % 3])];
  const sand = { ...falling('windrow', 8), material: 'salt', arrives: true, breakFrame: 75 };
  const track = await record({ frameCount: 90, solids: [], wind: {
    seed: 'calm', direction: [1, 0, 0], intensity: 0, startFrame: 0, endFrame: 0,
  }, breaks: [plate, { ...stub, material: 'wood' }, sand] });
  const impact = track.impacts.find(i => i.objectId === 'drop-01')!;
  expect.soft(Math.abs(impact.frame / track.fps / Math.sqrt(2 * 2.84 / 9.81) - 1)).toBeLessThanOrEqual(0.05);
  expect.soft(Math.abs(impact.speed / Math.sqrt(2 * 2.84 * 9.81) - 1)).toBeLessThanOrEqual(0.05);
  expect.soft(damping.size).toBe(1);
  for (const pair of damping) {
    const [linear, angular] = JSON.parse(pair);
    expect.soft(linear).toBeLessThanOrEqual(Math.fround(0.1));
    expect.soft(angular).toBeLessThanOrEqual(0.5);
  }
});
