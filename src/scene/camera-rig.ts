import { Box3, MathUtils, Spherical, Vector3, type Object3D, type PerspectiveCamera } from 'three/webgpu';
import type { Diorama } from '../core/system';

const MIN_EYE_HEIGHT = 0.5;

export class CameraRig {
  private spec?: Diorama['camera'];
  private reducedMotion = false;
  private readonly orbitNow = new Spherical();
  private readonly orbitGoal = new Spherical();
  private readonly targetGoal = new Vector3();
  private readonly targetNow = new Vector3();
  private readonly previousTarget = new Vector3();
  private readonly eye = new Vector3();
  private readonly previousEye = new Vector3();
  private readonly bounds = new Box3();
  private models: readonly Object3D[] = [];
  readonly target = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {}

  get configured() { return this.spec !== undefined; }

  configure(spec: Diorama['camera'], models: readonly Object3D[] = []) {
    this.spec = spec;
    this.models = models;
    this.targetGoal.fromArray(spec.target);
    this.orbitGoal.set(spec.distance, MathUtils.degToRad(90 - spec.pitchDeg), MathUtils.degToRad(spec.yawDeg));
    this.constrainPitch();
    this.snap();
  }

  clear() { this.spec = undefined; this.models = []; }

  setReducedMotion(enabled: boolean) {
    this.reducedMotion = enabled;
    if (enabled && this.spec) this.snap();
  }

  orbit(yawDeg: number, pitchDeg: number) {
    if (!this.spec) return;
    const { pitchDeg: pitch, yawDeg: yaw, orbitLimitDeg: limit } = this.spec;
    const { clamp, degToRad } = MathUtils;
    this.orbitGoal.theta = clamp(this.orbitGoal.theta + degToRad(yawDeg), degToRad(yaw - limit), degToRad(yaw + limit));
    this.orbitGoal.phi = clamp(this.orbitGoal.phi - degToRad(pitchDeg),
      degToRad(Math.max(0, 90 - pitch - limit)), degToRad(Math.min(180, 90 - pitch + limit)));
    this.constrainPitch();
    if (this.reducedMotion) this.snap();
  }

  zoom(factor: number) {
    if (!this.spec) return;
    this.orbitGoal.radius = MathUtils.clamp(this.orbitGoal.radius * factor, ...this.spec.zoom);
    this.constrainPitch();
    if (this.reducedMotion) this.snap();
  }

  focus(point: Vector3 | null) {
    if (!this.spec) return;
    if (point) this.targetGoal.copy(point);
    else this.targetGoal.fromArray(this.spec.target);
    this.constrainPitch();
    if (this.reducedMotion) this.snap();
  }

  step(seconds: number) {
    if (!this.spec || this.reducedMotion) return;
    this.previousTarget.copy(this.targetNow);
    this.previousEye.copy(this.eye);
    const from = this.orbitNow;
    const to = this.orbitGoal;
    const difference = Math.max(Math.abs(from.radius - to.radius), Math.abs(from.phi - to.phi),
      Math.abs(from.theta - to.theta), this.targetNow.distanceTo(this.targetGoal));
    if (difference > 0) this.apply(difference < 1e-7 ? 1 : 1 - Math.exp(-12 * seconds));
  }

  private apply(amount: number) {
    const from = this.orbitNow;
    const to = this.orbitGoal;
    from.set(MathUtils.lerp(from.radius, to.radius, amount), MathUtils.lerp(from.phi, to.phi, amount),
      MathUtils.lerp(from.theta, to.theta, amount));
    this.targetNow.lerp(this.targetGoal, amount);
    this.eye.setFromSpherical(from).add(this.targetNow);
  }

  private constrainPitch() {
    const vertical = (MIN_EYE_HEIGHT - this.targetGoal.y) / this.orbitGoal.radius;
    this.orbitGoal.phi = Math.min(this.orbitGoal.phi, Math.acos(MathUtils.clamp(vertical, -1, 1)));
    this.orbitGoal.makeSafe();
  }

  private snap() {
    this.apply(1);
    this.previousEye.copy(this.eye);
    this.previousTarget.copy(this.targetNow);
    this.draw(1);
  }

  draw(alpha: number) {
    if (!this.spec) return;
    this.target.lerpVectors(this.previousTarget, this.targetNow, alpha);
    const eye = this.camera.position.lerpVectors(this.previousEye, this.eye, alpha);
    eye.y = Math.max(eye.y, MIN_EYE_HEIGHT);
    // Check the rendered pose, including interpolated movement and transformed models.
    for (const model of this.models) {
      const bounds = this.bounds.setFromObject(model).expandByScalar(this.camera.near);
      if (eye.x >= bounds.min.x && eye.x <= bounds.max.x && eye.z >= bounds.min.z && eye.z <= bounds.max.z) {
        eye.y = Math.max(eye.y, bounds.max.y);
      }
    }
    this.camera.lookAt(this.target);
    this.camera.updateMatrixWorld();
  }
}

// The scene and input systems share the rig for their context camera.
const rigs = new WeakMap<PerspectiveCamera, CameraRig>();
export function rigFor(camera: PerspectiveCamera) {
  let rig = rigs.get(camera);
  if (!rig) {
    rig = new CameraRig(camera);
    rigs.set(camera, rig);
  }
  return rig;
}
