import { MathUtils, Spherical, Vector3, type PerspectiveCamera } from 'three/webgpu';
import type { Diorama } from '../core/system';

export class CameraRig {
  private spec?: Diorama['camera'];
  private reducedMotion = false;
  private readonly orbitNow = new Spherical();
  private readonly orbitGoal = new Spherical();
  private readonly targetGoal = new Vector3();
  readonly target = new Vector3();

  constructor(private readonly camera: PerspectiveCamera) {}

  get configured() { return this.spec !== undefined; }

  configure(spec: Diorama['camera']) {
    this.spec = spec;
    this.targetGoal.fromArray(spec.target);
    this.orbitGoal.set(spec.distance, MathUtils.degToRad(90 - spec.pitchDeg), MathUtils.degToRad(spec.yawDeg));
    this.orbitGoal.makeSafe();
    this.apply(1);
  }

  clear() { this.spec = undefined; }

  setReducedMotion(enabled: boolean) {
    this.reducedMotion = enabled;
    if (enabled && this.spec) this.apply(1);
  }

  orbit(yawDeg: number, pitchDeg: number) {
    if (!this.spec) return;
    const { pitchDeg: pitch, yawDeg: yaw, orbitLimitDeg: limit } = this.spec;
    const { clamp, degToRad } = MathUtils;
    this.orbitGoal.theta = clamp(this.orbitGoal.theta + degToRad(yawDeg), degToRad(yaw - limit), degToRad(yaw + limit));
    this.orbitGoal.phi = clamp(this.orbitGoal.phi - degToRad(pitchDeg),
      degToRad(Math.max(0, 90 - pitch - limit)), degToRad(Math.min(180, 90 - pitch + limit)));
    this.orbitGoal.makeSafe();
    if (this.reducedMotion) this.apply(1);
  }

  zoom(factor: number) {
    if (!this.spec) return;
    this.orbitGoal.radius = MathUtils.clamp(this.orbitGoal.radius * factor, ...this.spec.zoom);
    if (this.reducedMotion) this.apply(1);
  }

  focus(point: Vector3 | null) {
    if (!this.spec) return;
    if (point) this.targetGoal.copy(point);
    else this.targetGoal.fromArray(this.spec.target);
    if (this.reducedMotion) this.apply(1);
  }

  step(seconds: number) {
    if (!this.spec || this.reducedMotion) return;
    const from = this.orbitNow;
    const to = this.orbitGoal;
    const difference = Math.max(Math.abs(from.radius - to.radius), Math.abs(from.phi - to.phi),
      Math.abs(from.theta - to.theta), this.target.distanceTo(this.targetGoal));
    if (difference > 0) this.apply(difference < 1e-7 ? 1 : 1 - Math.exp(-12 * seconds));
  }

  private apply(amount: number) {
    const from = this.orbitNow;
    const to = this.orbitGoal;
    from.set(MathUtils.lerp(from.radius, to.radius, amount), MathUtils.lerp(from.phi, to.phi, amount),
      MathUtils.lerp(from.theta, to.theta, amount));
    this.target.lerp(this.targetGoal, amount);
    this.camera.position.setFromSpherical(from).add(this.target);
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
