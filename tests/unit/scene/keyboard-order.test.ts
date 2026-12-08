import { BoxGeometry, Mesh, Object3D, PerspectiveCamera } from 'three/webgpu';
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
  expect(screenOrder(models, camera)).toEqual(['top', 'left', 'right']);
  camera.position.z = -6;
  camera.lookAt(0, 0, 0);
  expect(screenOrder(models, camera)).toEqual(['top', 'right', 'left']);
});

it('starts at either end, yields at both boundaries and copes with an empty list', () => {
  const order = ['top', 'left', 'right'];
  expect(nextClickable(order, null, false)).toBe('top');
  expect(nextClickable(order, null, true)).toBe('right');
  expect(nextClickable(order, 'top', false)).toBe('left');
  expect(nextClickable(order, 'right', false)).toBeNull();
  expect(nextClickable(order, 'top', true)).toBeNull();
  expect(nextClickable([], 'gone', true)).toBeNull();
});

it('groups centres within half the projected object height and separates the next row', () => {
  const camera = new PerspectiveCamera(45, 1);
  camera.position.z = 100;
  const models = new Map<string, Object3D>();
  for (const [id, x, y] of [['right', 1, 1.4], ['left', -1, 1], ['below', -2, 0.4]] as const) {
    const mesh = new Mesh(new BoxGeometry(1, 1, 1));
    mesh.position.set(x, y, 0);
    models.set(id, mesh);
  }
  expect(screenOrder(models, camera)).toEqual(['left', 'right', 'below']);
});
