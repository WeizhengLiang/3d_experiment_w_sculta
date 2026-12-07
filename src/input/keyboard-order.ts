import { Box3, Vector3, type Object3D, type PerspectiveCamera } from 'three/webgpu';

export function objectCenter(root: Object3D, out: Vector3) {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3().setFromObject(root);
  return bounds.isEmpty() ? root.getWorldPosition(out) : bounds.getCenter(out);
}

export function screenOrder(objects: ReadonlyMap<string, Object3D>, camera: PerspectiveCamera, height: number) {
  camera.updateWorldMatrix(true, false);
  const point = new Vector3();
  const positions = Array.from(objects, ([id, root]) => {
    objectCenter(root, point).project(camera);
    // Quantize to rendered rows so subpixel noise cannot reverse a horizontal row.
    return { id, x: point.x, row: Math.round((1 - point.y) * height / 2) };
  });
  return positions.sort((a, b) => a.row - b.row || a.x - b.x || a.id.localeCompare(b.id)).map(p => p.id);
}

export function nextClickable(order: string[], current: string | null, reverse: boolean) {
  if (!order.length) return null;
  const index = current === null ? -1 : order.indexOf(current);
  if (index < 0) return order[reverse ? order.length - 1 : 0];
  return order[(index + (reverse ? -1 : 1) + order.length) % order.length];
}
