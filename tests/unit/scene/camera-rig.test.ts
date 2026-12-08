import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { expect, it } from 'vitest';
import { CameraRig } from '../../../src/scene/camera-rig';
import type { Diorama } from '../../../src/core/system';

const orbit: Diorama['camera'] = {
  target: [1, 2, 3], distance: 10, pitchDeg: 0, yawDeg: 90, orbitLimitDeg: 30, zoom: [6, 12],
};

it('damps focus over game ticks and settles on the manifest target when cleared', () => {
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera);
  rig.configure(orbit);
  expect(camera.position.x).toBeCloseTo(11);
  rig.focus(new Vector3(5, 2, 3));
  rig.step(1 / 60);
  rig.draw(1);
  expect(camera.position.x).toBeGreaterThan(11);
  expect(camera.position.x).toBeLessThan(15);
  rig.step(5);
  rig.draw(1);
  expect(camera.position.x).toBeCloseTo(15);
  rig.focus(null);
  rig.step(5);
  rig.draw(1);
  expect(camera.position.x).toBeCloseTo(11);
});

it('applies bounded orbit and zoom immediately with reduced motion, with no drift', () => {
  const camera = new PerspectiveCamera();
  const rig = new CameraRig(camera);
  rig.configure(orbit);
  rig.setReducedMotion(true);
  rig.orbit(180, 180);
  rig.zoom(0.01);
  const offset = camera.position.clone().sub(new Vector3(...orbit.target));
  expect(offset.length()).toBeCloseTo(6);
  expect(Math.atan2(offset.x, offset.z) * 180 / Math.PI).toBeCloseTo(120);
  expect(Math.asin(offset.y / 6) * 180 / Math.PI).toBeCloseTo(30);
  rig.zoom(100);
  expect(camera.position.distanceTo(new Vector3(...orbit.target))).toBeCloseTo(12);
  const before = camera.position.clone();
  rig.step(1);
  rig.draw(0.5);
  expect(camera.position.equals(before)).toBe(true);
});
