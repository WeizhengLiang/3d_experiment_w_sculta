import { Box3, Mesh, Scene, Vector3 } from 'three/webgpu';
import { createStage } from '../../src/render/stage';
import { dioramaSchema } from '../../src/scene/manifest';

// Only the flat salt surface can support debris at y = 0. Exclude the
// rounded lip, the wooden base and the larger shadow receiver underneath.
export function boardTop(manifest: unknown) {
  const scene = new Scene(), stage = createStage(scene);
  stage.setSize(...dioramaSchema.parse(manifest).sizeM);
  scene.updateMatrixWorld(true);
  const bounds = new Box3(), v = new Vector3();
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const pos = node.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).applyMatrix4(node.matrixWorld);
      if (Math.abs(v.y) < 1e-6) bounds.expandByPoint(v);
    }
  });
  stage.dispose();
  if (bounds.isEmpty()) throw new Error('Stage has no salt surface at ground level');
  return bounds;
}
