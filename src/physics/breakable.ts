import { BoxGeometry, Group, Mesh, Quaternion, Vector3, type Material, type Object3D } from 'three/webgpu';
import type { GameEvents } from '../core/events';
import type { LookService } from '../core/system';
import type { BoxSpec, Pose, RecordedBreak } from './track';

const position = new Vector3();
const rotation = new Quaternion();

export function setPose(mesh: Object3D, pose: Pose) {
  mesh.position.fromArray(pose);
  mesh.quaternion.fromArray(pose, 3);
}

export class Breakable {
  private readonly fragments = new Group();
  private readonly recorded: { mesh: Object3D; frames: Pose[] }[] = [];
  private readonly hidden: Object3D[] = [];
  private readonly outer: Material[];
  private inner?: Material;

  constructor(
    readonly group: RecordedBreak, private readonly intact: Object3D, private readonly look: LookService,
    readonly shards?: readonly Object3D[],
  ) {
    const mesh = intact.getObjectByProperty('isMesh', true);
    const exterior = mesh instanceof Mesh ? mesh.material : look.material(group.material);
    this.outer = Array.isArray(exterior) ? exterior : [exterior];
  }

  get broken() { return this.fragments.parent !== null; }

  fracture(scene: Object3D, frame: number): GameEvents['break'] {
    const { group, intact } = this;
    const singleMesh = intact instanceof Mesh;
    const originals = singleMesh ? [intact] : intact.children;
    for (const node of originals) {
      if (node.visible) {
        this.hidden.push(node);
        node.visible = false;
      }
    }

    // Loaded model groups remain the raycast roots. Cancel their world transform
    // once so the fragments below them take the recorded world-space poses.
    const parent = singleMesh ? intact.parent ?? scene : intact;
    parent.updateWorldMatrix(true, false);
    this.fragments.matrixAutoUpdate = false;
    this.fragments.matrix.copy(parent.matrixWorld).invert();
    parent.add(this.fragments);
    for (const [index, piece] of group.pieces.entries()) {
      const mesh = this.shards ? this.shards[index] : this.makeBox(piece);
      setPose(mesh, piece.frames[frame - group.breakFrame]);
      this.fragments.add(mesh);
      this.recorded.push({ mesh, frames: piece.frames });
    }
    intact.getWorldPosition(position);
    return { objectId: group.objectId, kind: group.kind, at: [position.x, position.y, position.z] };
  }

  faceMaterials(box: BoxSpec) {
    return Array.from({ length: 6 }, (_, face) => {
      if (box.innerFaces.includes(face)) return this.inner ??= this.look.material(this.group.material, { inner: true });
      return this.outer[face] ?? this.outer[0];
    });
  }

  private makeBox(box: BoxSpec) {
    const [x, y, z] = box.halfExtents;
    const geometry = new BoxGeometry(x * 2, y * 2, z * 2);
    const materials = this.faceMaterials(box);
    const palette = [...new Set(materials)];
    const indices = geometry.getIndex()!;
    const ordered: number[] = [];
    geometry.clearGroups();
    for (const [index, material] of palette.entries()) {
      const start = ordered.length;
      for (const [face, faceMaterial] of materials.entries()) {
        if (faceMaterial === material) ordered.push(...indices.array.subarray(face * 6, face * 6 + 6));
      }
      geometry.addGroup(start, ordered.length - start, index);
    }
    geometry.setIndex(ordered);
    const mesh = new Mesh(geometry, palette.length === 1 ? palette[0] : palette);
    mesh.name = box.id;
    mesh.userData.objectId = this.group.objectId;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  draw(frame: number, alpha: number) {
    const index = frame - this.group.breakFrame;
    for (const { mesh, frames } of this.recorded) {
      setPose(mesh, frames[index]);
      const next = frames[index + 1];
      if (!alpha || !next) continue;
      mesh.position.lerp(position.fromArray(next), alpha);
      mesh.quaternion.slerp(rotation.fromArray(next, 3), alpha);
    }
  }

  clear() {
    this.fragments.removeFromParent();
    if (!this.shards) {
      for (const mesh of this.fragments.children) if (mesh instanceof Mesh) mesh.geometry.dispose();
    }
    this.fragments.clear();
    this.inner?.dispose();
    for (const node of this.hidden) node.visible = true;
  }
}
