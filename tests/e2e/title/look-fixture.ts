import { BoxGeometry, Mesh, MeshStandardMaterial, type Scene } from 'three/webgpu';

// createStage rounds this 2 m sample and applies the clay material that the look probe measures.
export function addClaySample(scene: Scene) {
  const box = new Mesh(new BoxGeometry(2, 2, 2), new MeshStandardMaterial({ color: 0xb76e4d }));
  box.position.y = 1;
  box.castShadow = true;
  scene.add(box);
}
