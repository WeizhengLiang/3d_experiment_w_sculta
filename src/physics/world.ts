import type Rapier from '@dimforge/rapier3d-deterministic-compat';
import type { GameEvents, Vec3 } from '../core/events';
import type { MaterialKind, WindField } from '../core/system';
import type { BoxSpec, Pose } from './track';

type Engine = typeof Rapier;
let engine: Promise<Engine> | undefined;

export function loadRapier(): Promise<Engine> {
  return engine ??= import('@dimforge/rapier3d-deterministic-compat').then(async ({ default: api }) => {
    await api.init();
    return api;
  }).catch(error => { engine = undefined; throw error; });
}

type Body = {
  id: string; material: MaterialKind; body: Rapier.RigidBody; velocity: Vec3;
};
type Impact = GameEvents['impact'];
const still: Vec3 = [0, 0, 0];
const dt = 1 / 60;
const maxDebris = 300;

/** Shared by the offline recorder and the cosmetic debris simulation. */
export class BoxWorld {
  private readonly api: Engine;
  private readonly world: Rapier.World;
  private readonly contacts: Rapier.EventQueue;
  private readonly colliders = new Map<number, Body>();
  private readonly bodies = new Map<string, Body>();

  constructor(api: Engine) {
    this.api = api;
    this.world = new api.World({ x: 0, y: -9.81, z: 0 });
    this.world.timestep = dt;
    this.contacts = new api.EventQueue(true);
    this.world.createCollider(new api.ColliderDesc(new api.HalfSpace({ x: 0, y: 1, z: 0 })));
  }

  get size() { return this.bodies.size; }

  private add(box: BoxSpec, pose: Pose, material: MaterialKind, fixed: boolean) {
    const [x, y, z, qx, qy, qz, w] = pose;
    const desc = fixed ? this.api.RigidBodyDesc.fixed() : this.api.RigidBodyDesc.dynamic();
    const body = this.world.createRigidBody(desc.setTranslation(x, y, z).setRotation({ x: qx, y: qy, z: qz, w }));
    const collider = this.world.createCollider(this.api.ColliderDesc.cuboid(...box.halfExtents)
      .setActiveEvents(this.api.ActiveEvents.COLLISION_EVENTS), body);
    const entry: Body = { id: box.id, body, material, velocity: [0, 0, 0] };
    this.colliders.set(collider.handle, entry);
    this.bodies.set(box.id, entry);
  }

  addRecorded(box: BoxSpec, pose: Pose, material: MaterialKind) {
    this.add(box, pose, material, true);
  }

  release(id: string) {
    this.bodies.get(id)!.body.setBodyType(this.api.RigidBodyType.Dynamic, true);
  }

  addDebris(box: BoxSpec, pose: Pose, material: MaterialKind) {
    if (this.size >= maxDebris) {
      // Insertion order is birth order. The renderer retains the last sleeping pose.
      let oldest: Body | undefined;
      for (const entry of this.bodies.values()) {
        if (entry.body.isSleeping()) { oldest = entry; break; }
      }
      if (!oldest) return false;
      this.colliders.delete(oldest.body.collider(0).handle);
      oldest.body.setBodyType(this.api.RigidBodyType.Fixed, false);
      this.bodies.delete(oldest.id);
    }
    this.add(box, pose, material, false);
    return true;
  }

  pose(id: string): Pose | undefined {
    const body = this.bodies.get(id)?.body;
    if (!body) return undefined;
    const p = body.translation();
    const q = body.rotation();
    return [p.x, p.y, p.z, q.x, q.y, q.z, q.w];
  }

  step(wind: Pick<WindField, 'sample'>, impact: (event: Impact) => void) {
    for (const entry of this.bodies.values()) {
      const { body, velocity } = entry;
      if (!body.isDynamic()) continue;
      const p = body.translation();
      const [wx, wy, wz] = wind.sample([p.x, p.y, p.z]);
      if (wx || wy || wz) {
        const scale = body.mass() * dt;
        body.applyImpulse({ x: wx * scale, y: wy * scale, z: wz * scale }, true);
      }
      const v = body.linvel();
      velocity[0] = v.x;
      velocity[1] = v.y;
      velocity[2] = v.z;
    }
    const hits: Impact[] = [];
    this.world.step(this.contacts);
    this.contacts.drainCollisionEvents((h1, h2, started) => {
      if (!started) return;
      const a = this.colliders.get(h1);
      const b = this.colliders.get(h2);
      const moving = a?.body.isDynamic() ? a : b;
      if (!moving?.body.isDynamic()) return;
      const va = a?.velocity ?? still;
      const vb = b?.velocity ?? still;
      const speed = Math.hypot(va[0] - vb[0], va[1] - vb[1], va[2] - vb[2]);
      if (!speed) return;
      let p = moving.body.translation();
      this.world.contactPair(this.world.getCollider(h1), this.world.getCollider(h2), manifold => {
        if (manifold.numSolverContacts()) p = manifold.solverContactPoint(0) ?? p;
      });
      hits.push({ objectId: moving.id, material: moving.material, speed, at: [p.x, p.y, p.z] });
    });
    // Listeners may skip and dispose the world. Finish draining WASM before dispatch.
    for (const hit of hits) impact(hit);
  }

  dispose() {
    this.contacts.free();
    this.world.free();
    this.colliders.clear();
    this.bodies.clear();
  }
}
