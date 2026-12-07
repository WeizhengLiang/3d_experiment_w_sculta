import { Color, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial, Object3D, type Scene } from 'three/webgpu';
import type { Vec3 } from '../core/events';
import type { WindField } from '../core/system';

const motes = 24;
const lifetime = 0.9;

export class DustBursts {
  private readonly shape = new IcosahedronGeometry(1, 0);
  private readonly clay = new MeshBasicMaterial({ transparent: true, opacity: 0.56, depthWrite: false });
  private readonly active: { mesh: InstancedMesh; age: number; strength: number; wind: Vec3 }[] = [];
  private readonly pose = new Object3D();

  constructor(private scene: Scene, private field: WindField) {}

  spawn(at: Vec3, strength: number) {
    if (this.active.length === 12) this.remove(0);
    const mesh = new InstancedMesh(this.shape, this.clay, motes);
    mesh.name = 'Impact dust';
    mesh.position.fromArray(at);
    mesh.frustumCulled = false;
    const tint = new Color();
    for (let i = 0; i < motes; i++) {
      mesh.setColorAt(i, tint.setHSL(0.081, 0.23, 0.42 + (i % 7) * 0.045));
    }
    const burst = { mesh, age: 0, strength, wind: this.field.sample(at) };
    this.active.push(burst);
    this.draw(burst);
    this.scene.add(mesh);
  }

  step(dt: number) {
    for (let i = this.active.length - 1; i >= 0; i--) {
      const burst = this.active[i];
      burst.age += dt;
      if (burst.age >= lifetime) this.remove(i);
      else this.draw(burst);
    }
  }

  private draw({ mesh, age, strength, wind }: (typeof this.active)[number]) {
    const fade = 1 - age / lifetime;
    for (let i = 0; i < motes; i++) {
      const angle = i * 2.39996;
      const distance = strength * (0.03 + age * (0.24 + (i % 7) * 0.17));
      this.pose.position.set(
        Math.cos(angle) * distance + wind[0] * age * 0.25,
        strength * (0.04 + age * (0.5 + (i % 5) * 0.17) * fade) + wind[1] * age * 0.25,
        Math.sin(angle) * distance + wind[2] * age * 0.25,
      );
      this.pose.scale.setScalar(strength * (0.055 + (i % 4) * 0.03) * fade);
      this.pose.updateMatrix();
      mesh.setMatrixAt(i, this.pose.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  private remove(i: number) {
    const [{ mesh }] = this.active.splice(i, 1);
    mesh.removeFromParent();
    mesh.dispose();
  }

  clear() { while (this.active.length) this.remove(this.active.length - 1); }

  dispose() {
    this.clear();
    this.shape.dispose();
    this.clay.dispose();
  }
}
