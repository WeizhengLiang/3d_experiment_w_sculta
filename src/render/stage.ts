import { BoxGeometry, Group, Mesh, MeshStandardMaterial, PlaneGeometry, Scene, ShadowNodeMaterial } from 'three/webgpu';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { makeMaterial } from './materials';

export function createStage(scene: Scene) {
  // The foundation title supplies an unnamed 100 m plane and a 2 m clay box.
  // Only adopt those boot props. Diorama meshes receive their materials from the service.
  const plane = scene.children.find(child =>
    child instanceof Mesh && child.geometry instanceof PlaneGeometry &&
    child.geometry.parameters.width === 100 && child.geometry.parameters.height === 100 &&
    child.material instanceof MeshStandardMaterial && child.material.color.getHex() === 0xddcbb0,
  );
  if (plane) scene.remove(plane);
  const box = scene.children.find(child =>
    child instanceof Mesh && child.geometry instanceof BoxGeometry &&
    child.geometry.parameters.width === 2 && child.geometry.parameters.height === 2 &&
    child.geometry.parameters.depth === 2 && child.material instanceof MeshStandardMaterial &&
    child.material.color.getHex() === 0xb76e4d,
  );

  function rounded(width: number, height: number, depth: number, radius: number) {
    const geometry = new RoundedBoxGeometry(width, height, depth, 3, radius);
    geometry.deleteAttribute('uv');
    return geometry;
  }
  const originalBox = box instanceof Mesh ? { geometry: box.geometry, material: box.material } : null;
  if (box instanceof Mesh) {
    box.geometry = rounded(2, 2, 2, 0.13);
    box.material = makeMaterial('clay');
  }

  const stage = new Group();
  const salt = new Mesh(rounded(5.3, 0.13, 3.8, 0.05), makeMaterial('salt'));
  salt.position.y = -0.065;
  const table = new Mesh(rounded(5.75, 0.35, 4.25, 0.065), makeMaterial('wood'));
  table.position.y = -0.305;
  salt.castShadow = salt.receiveShadow = table.castShadow = table.receiveShadow = true;
  const shadow = new Mesh(new PlaneGeometry(28, 28), new ShadowNodeMaterial({ opacity: 0.24, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = -0.483;
  shadow.receiveShadow = true;
  stage.add(salt, table, shadow);
  if (box) stage.position.set(-0.44, 0, -0.56);
  scene.add(stage);
  return {
    setSize(width: number, depth: number) {
      stage.position.set(0, 0, 0);
      stage.scale.set(width / 5.3, 1, depth / 3.8);
    },
    dispose() {
      scene.remove(stage);
      for (const mesh of [salt, table, shadow]) {
        mesh.geometry.dispose();
        mesh.material.dispose();
      }
      if (plane) scene.add(plane);
      if (box instanceof Mesh && originalBox) {
        box.geometry.dispose();
        box.material.dispose();
        box.geometry = originalBox.geometry;
        box.material = originalBox.material;
      }
    },
  };
}
