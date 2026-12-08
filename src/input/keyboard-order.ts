import { Box3, Matrix4, Vector3, type Object3D, type PerspectiveCamera } from 'three/webgpu';

export function objectCenter(root: Object3D, out: Vector3) {
  root.updateWorldMatrix(true, true);
  const bounds = new Box3().setFromObject(root);
  return bounds.isEmpty() ? root.getWorldPosition(out) : bounds.getCenter(out);
}

export function screenOrder(objects: ReadonlyMap<string, Object3D>, camera: PerspectiveCamera) {
  camera.updateWorldMatrix(true, false);
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const bounds = new Box3();
  const center = new Vector3();
  const positions = Array.from(objects, ([id, root]) => {
    root.updateWorldMatrix(true, true);
    bounds.setFromObject(root).applyMatrix4(projection);
    if (bounds.isEmpty()) root.getWorldPosition(center).project(camera);
    else bounds.getCenter(center);
    return { id, x: center.x, y: center.y, halfHeight: bounds.isEmpty() ? 0 : (bounds.max.y - bounds.min.y) / 2 };
  }).sort((a, b) => b.y - a.y);

  // Compare vertical neighbours first. A perspective row can slope across the screen.
  const rows: typeof positions[] = [];
  for (const [i, item] of positions.entries()) {
    const previous = positions[i - 1];
    if (!previous || previous.y - item.y > (previous.halfHeight + item.halfHeight) / 2) rows.push([]);
    rows[rows.length - 1].push(item);
  }
  return rows.flatMap(row => row.sort((a, b) => a.x - b.x || a.id.localeCompare(b.id)).map(item => item.id));
}

export function nextClickable(order: string[], current: string | null, reverse: boolean) {
  const index = current === null ? -1 : order.indexOf(current);
  if (index < 0) return order[reverse ? order.length - 1 : 0] ?? null;
  return order[index + (reverse ? -1 : 1)] ?? null;
}
