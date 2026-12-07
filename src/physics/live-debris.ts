import {
  DynamicDrawUsage, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Vector3,
  type Material, type Scene,
} from 'three/webgpu';
import type { Breakable } from './breakable';
import type { WindField } from '../core/system';
import type { BoxSpec, Pose } from './track';
import type { BoxWorld } from './world';

// One unit plane for each BoxGeometry face, in the same normal and UV order.
const quarterTurn = Math.PI / 2;
const faces = [
  new Matrix4().makeRotationY(quarterTurn).setPosition(0.5, 0, 0),
  new Matrix4().makeRotationY(-quarterTurn).setPosition(-0.5, 0, 0),
  new Matrix4().makeRotationX(-quarterTurn).setPosition(0, 0.5, 0),
  new Matrix4().makeRotationX(quarterTurn).setPosition(0, -0.5, 0),
  new Matrix4().makeTranslation(0, 0, 0.5),
  new Matrix4().makeRotationY(Math.PI).setPosition(0, 0, -0.5),
];
const position = new Vector3(), rotation = new Quaternion(), boxMatrix = new Matrix4(), faceMatrix = new Matrix4();

/** One draw per distinct material, including frozen chips from earlier breaks. */
export class LiveDebris {
  private readonly geometry = new PlaneGeometry();
  private readonly batches = new Map<Material, InstancedMesh>();
  private readonly moving = new Map<string, (pose: Pose) => void>();
  private readonly driveColliders: ((frame: number) => void)[] = [];

  constructor(scene: Scene, bindings: Breakable[], private readonly world: BoxWorld) {
    const counts = new Map<Material, number>();
    for (const binding of bindings) {
      const { group } = binding;
      for (const piece of group.pieces) {
        const move = world.addPlaybackBox(piece, piece.frames[0], group.material);
        this.driveColliders.push(frame => move(piece.frames[Math.max(0, frame - group.breakFrame)]));
      }
      for (const chip of binding.group.debris) {
        for (const mat of binding.faceMaterials(chip)) counts.set(mat, (counts.get(mat) ?? 0) + 1);
      }
    }
    scene.updateWorldMatrix(true, false);
    for (const [mat, count] of counts) {
      const batch = new InstancedMesh(this.geometry, mat, count);
      batch.count = 0;
      batch.matrixAutoUpdate = false;
      batch.matrix.copy(scene.matrixWorld).invert();
      batch.frustumCulled = false;
      batch.raycast = () => {};
      batch.castShadow = batch.receiveShadow = true;
      batch.instanceMatrix.setUsage(DynamicDrawUsage);
      scene.add(batch);
      this.batches.set(mat, batch);
    }
  }

  private reserveFaces(box: BoxSpec, materials: Material[]) {
    const scale = new Vector3(...box.halfExtents).multiplyScalar(2);
    const slots = materials.map(mat => {
      const batch = this.batches.get(mat)!;
      return { batch, index: batch.count++ };
    });
    return (pose: Pose) => {
      boxMatrix.compose(position.fromArray(pose), rotation.fromArray(pose, 3), scale);
      for (let face = 0; face < slots.length; face++) {
        const { batch, index } = slots[face];
        batch.setMatrixAt(index, faceMatrix.multiplyMatrices(boxMatrix, faces[face]));
        batch.instanceMatrix.needsUpdate = true;
      }
    };
  }

  spawn(binding: Breakable) {
    for (const chip of binding.group.debris) {
      if (!this.world.addDebris(chip, chip.pose, binding.group.material)) continue;
      const draw = this.reserveFaces(chip, binding.faceMaterials(chip));
      draw(chip.pose);
      this.moving.set(chip.id, draw);
    }
  }

  step(frame: number, wind: WindField) {
    for (const drive of this.driveColliders) drive(frame);
    const hits = this.world.step(wind);
    for (const [id, draw] of this.moving) {
      const pose = this.world.pose(id);
      if (pose) draw(pose);
      else this.moving.delete(id); // Frozen instances keep their last sleeping pose.
    }
    return hits;
  }

  dispose() {
    this.world.dispose();
    for (const batch of this.batches.values()) {
      batch.removeFromParent();
      batch.dispose();
    }
    this.geometry.dispose();
  }
}
