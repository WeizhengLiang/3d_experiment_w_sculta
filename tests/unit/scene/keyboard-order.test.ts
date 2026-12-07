import { Object3D, PerspectiveCamera } from 'three/webgpu';
import { expect, it } from 'vitest';
import { screenOrder, nextClickable } from '../../../src/input/keyboard-order';

it('orders projected rows top to bottom and each row left to right after orbiting', () => {
  const camera = new PerspectiveCamera(45, 1);
  const models = new Map<string, Object3D>();
  for (const [id, x, y] of [['right', 1, 0], ['top', 0, 1], ['left', -1, 0]] as const) {
    const root = new Object3D();
    root.position.set(x, y, 0);
    models.set(id, root);
  }
  camera.position.z = 6;
  camera.lookAt(0, 0, 0);
  expect(screenOrder(models, camera, 500)).toEqual(['top', 'left', 'right']);
  camera.position.z = -6;
  camera.lookAt(0, 0, 0);
  expect(screenOrder(models, camera, 500)).toEqual(['top', 'right', 'left']);
});

it('starts at either end, wraps both ways and copes with an empty list', () => {
  const order = ['top', 'left', 'right'];
  expect(nextClickable(order, null, false)).toBe('top');
  expect(nextClickable(order, null, true)).toBe('right');
  expect(nextClickable(order, 'top', false)).toBe('left');
  expect(nextClickable(order, 'right', false)).toBe('top');
  expect(nextClickable(order, 'top', true)).toBe('right');
  expect(nextClickable([], 'gone', true)).toBeNull();
});
