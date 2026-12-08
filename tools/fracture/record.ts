import { Quaternion, Vector3 } from 'three';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { collapseTrackSchema, type CollapseTrack, type Pose } from '../../src/physics/track';
import { StormWind } from '../../src/world/wind';
import worldSystem from '../../src/world/system';
import { ServiceRegistry, type GameContext, type Services } from '../../src/core/system';
import { sceneSchema } from './scene';
import { cm, colliders } from './colliders';
import { impactRecorder, type Trace } from './impacts';

const dt = 1 / 60;
const density = { metal: 7.8, clay: 1.8, wood: 0.6, cloth: 1, salt: 2.2 };

export async function record(input: unknown, trace?: Trace): Promise<CollapseTrack> {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -9.81 * cm, z: 0 });
  const events = new rapier.EventQueue(true);
  try {
    // Cook in centimetres. Use the 5 cm hardware scale for solver tolerances:
    // 0.1 mm allowed penetration and 5 mm contact prediction.
    world.lengthUnit = 5;
    world.integrationParameters.normalizedAllowedLinearError = 0.002;
    world.integrationParameters.normalizedPredictionDistance = 0.1;
    world.integrationParameters.contact_natural_frequency = 600;
    world.integrationParameters.maxCcdSubsteps = 4;
    world.numSolverIterations = 10;
    world.numInternalPgsIterations = 2;
    const services = new ServiceRegistry<Services>();
    const provider: { init(ctx: Pick<GameContext, 'services'>): void } = worldSystem;
    provider.init({ services });
    const wind = services.get('wind');
    if (!(wind instanceof StormWind)) throw new Error('Expected the game storm wind provider');
    wind.reset(scene.wind.direction, scene.wind.seed);
    const fixed = new Map<number, string>();
    const ground = world.createCollider(rapier.ColliderDesc.cuboid(12 * cm, cm, 12 * cm)
      .setTranslation(0, -cm, 0).setContactSkin(0.1)
      .setFriction(0.84).setFrictionCombineRule(rapier.CoefficientCombineRule.Max));
    fixed.set(ground.handle, 'ground');
    for (const solid of scene.solids) {
      for (const desc of colliders(solid)) {
        const collider = world.createCollider(desc.setContactSkin(0.035).setFriction(0.55)
          .setFrictionCombineRule(rapier.CoefficientCombineRule.Max));
        fixed.set(collider.handle, solid.id);
      }
    }
    const breaks = scene.breaks.map(g => ({ ...g, pieces: g.pieces.map(p => ({
      id: p.id, halfExtents: p.halfExtents, innerFaces: p.innerFaces, frames: [p.pose],
    })) }));
    const track: CollapseTrack = { version: 1, fps: 60, frameCount: scene.frameCount, breaks, impacts: [] };
    const createBodies = (g: number) => scene.breaks[g].pieces.map((piece, i) => {
      const group = scene.breaks[g];
      const [x, y, z, qx, qy, qz, w] = piece.pose;
      const [thin, middle] = [...piece.halfExtents].sort((a, b) => a - b);
      // The broad folded metal panels enclose air. Compact fittings use solid iron density.
      const fill = group.material === 'metal' ? Math.min(1, (2 * thin / middle) ** 2) : 1;
      const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x * cm, y * cm, z * cm)
        .setRotation({ x: qx, y: qy, z: qz, w }).setCcdEnabled(true)
        .setAngularDamping(0.5).setLinearDamping(0.05));
      const handles = colliders(piece).map(desc => world.createCollider(desc.setDensity(0.001 * density[group.material] * fill)
        .setFriction(group.arrives ? 0.9 : 0.24)
        .setFrictionCombineRule(group.arrives ? rapier.CoefficientCombineRule.Max : rapier.CoefficientCombineRule.Average)
        .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS), body).handle);
      const drag = group.material === 'clay' ? 3.6 : group.material === 'wood' ? 0.85 : 0.65;
      return { body, handles, quiet: 0, release: group.breakFrame, anchored: piece.anchored,
        piece: breaks[g].pieces[i], drag, material: group.material };
    });
    const arrivals = new Map<number, number[]>();
    const bodies = scene.breaks.flatMap((g, i) => {
      if (!g.arrives) return createBodies(i);
      arrivals.set(g.breakFrame, [...(arrivals.get(g.breakFrame) ?? []), i]);
      return [];
    });
    const pulls = scene.pulls.map(pull => {
      const entry = bodies.find(b => b.piece.id === pull.piece);
      if (!entry || pull.startFrame < entry.release || pull.endFrame <= pull.startFrame) {
        throw new Error('Invalid tension interval on ' + pull.piece);
      }
      const local = new Vector3().fromArray(pull.at).multiplyScalar(cm).sub(entry.body.translation())
        .applyQuaternion(new Quaternion().copy(entry.body.rotation()).invert());
      return { ...pull, body: entry.body, local, anchor: new Vector3().fromArray(pull.anchor).multiplyScalar(cm) };
    });
    const byHandle = new Map(bodies.flatMap(b => b.handles.map(h => [h, b] as const)));
    const impacts = impactRecorder(world, track, bodies, byHandle, fixed, trace);
    const releases = scene.breaks.map(g => g.breakFrame);
    const first = Math.min(...releases), last = Math.max(...releases);
    const lastFracture = Math.max(first, ...scene.breaks.filter(g => !g.arrives).map(g => g.breakFrame));
    for (let frame = first; frame < track.frameCount; frame++) {
      if (frame > first) {
        const tick = frame - 1;
        const active = tick >= scene.wind.startFrame && tick < scene.wind.endFrame && scene.wind.intensity > 0;
        const substeps = frame <= lastFracture + 1 ? 12 : 8;
        const step = dt / substeps;
        world.timestep = step;
        // Match the authored 60 Hz wind clock and 18-frame ramp. The load
        // below still follows the moving centre of pressure on every substep.
        wind.advance(tick * dt, active ? scene.wind.intensity : 0, dt);
        const gust = Math.min(1, Math.max(0, (frame - scene.wind.startFrame) / 18));
        for (let sub = 0; sub < substeps; sub++) {
          if (active) {
            for (const { body, material, drag, piece } of bodies) {
              if (!body.isDynamic() || body.isSleeping()) continue;
              const p = body.translation();
              const [wx, wy, wz] = wind.sample([p.x / cm, p.y / cm, p.z / cm]);
              const exposure = Math.min(1, Math.max(0.05, (p.y / cm - 0.15) / 1.7));
              const height = material === 'clay' ? 0.48 : 0.02;
              const point = { x: p.x, y: p.y + height * cm, z: p.z };
              const v = body.velocityAtPoint(point);
              const relative = new Vector3(wx - v.x / cm, wy - v.y / cm, wz - v.z / cm);
              let area = 1;
              if (material === 'metal' || material === 'clay') {
                // Normalise the exposed silhouette to the broad face used by the drag coefficient.
                const local = relative.clone().normalize().applyQuaternion(new Quaternion().copy(body.rotation()).invert());
                const [x, y, z] = piece.halfExtents;
                area = (Math.abs(local.x) * y * z + Math.abs(local.y) * x * z + Math.abs(local.z) * x * y)
                  / Math.max(x * y, x * z, y * z);
              }
              const scale = area * exposure * gust * body.mass() * cm * step * drag;
              body.applyImpulseAtPoint(relative.multiplyScalar(scale), point, false);
            }
          }
          for (const pull of pulls) {
            if (tick < pull.startFrame || tick >= pull.endFrame) continue;
            const t = (tick - pull.startFrame + sub / substeps) / (pull.endFrame - pull.startFrame);
            const point = pull.local.clone().applyQuaternion(pull.body.rotation()).add(pull.body.translation());
            const impulse = pull.anchor.clone().sub(point).normalize()
              .multiplyScalar(pull.newtons * Math.sin(Math.PI * t) * cm * step);
            pull.body.applyImpulseAtPoint(impulse, point, true);
          }
          impacts.beforeStep();
          world.step(events);
          events.drainCollisionEvents(impacts.contact);
          if (trace) impacts.persistentStrikes();
        }
        impacts.flush(frame);
      }
      // Grains aloft during the storm have no bearing surface in the tent or cart.
      for (const index of arrivals.get(frame) ?? []) {
        if (scene.breaks[index].material === 'salt') {
          // Settled sand resists sliding and rolling at the floor. Damp only
          // grounded pieces, with a 0.1 s decay time for residual motion.
          for (const { body, handles } of bodies) {
            if (!body.isDynamic()) continue;
            let grounded = false;
            for (const handle of handles) world.narrowPhase.contactPairsWith(handle, other => {
              if (other === ground.handle) grounded = true;
            });
            if (grounded) {
              body.setAngularDamping(10);
              body.setLinearDamping(10);
            }
          }
        }
        for (const entry of createBodies(index)) {
          bodies.push(entry);
          for (const handle of entry.handles) byHandle.set(handle, entry);
        }
      }
      for (const entry of bodies) {
        const { body, release, piece } = entry;
        if (frame === release && !entry.anchored) {
          body.setBodyType(rapier.RigidBodyType.Dynamic, true);
        }
        if (frame <= release) continue;
        if (entry.anchored) {
          piece.frames.push(piece.frames[0]);
          continue;
        }
        if (trace) {
          const w = body.angvel();
          const spin = Math.hypot(w.x, w.y, w.z);
          if (spin > trace.peakSpin.value) trace.peakSpin = { value: spin, frame, subject: piece.id };
        }
        const p = body.translation(), q = body.rotation();
        const pose: Pose = [p.x / cm, p.y / cm, p.z / cm, q.x, q.y, q.z, q.w];
        const prev = piece.frames.at(-1)!;
        const speed = Math.hypot(pose[0] - prev[0], pose[1] - prev[1], pose[2] - prev[2]) / dt;
        const angle = new Quaternion().fromArray(prev, 3).normalize().angleTo(new Quaternion().fromArray(pose, 3).normalize()) / dt;
        entry.quiet = speed < 0.02 && angle < 0.5 ? entry.quiet + 1 : 0;
        piece.frames.push(pose);
      }
      // Deactivate touching pieces together so an awake neighbour can carry
      // a contact impulse through the pile on the following substep.
      if (frame > lastFracture && bodies.some(e => e.quiet >= 30 && !e.body.isSleeping())) {
        const pending = new Set(bodies.filter(e => e.body.isDynamic()));
        while (pending.size) {
          const first = pending.values().next().value!;
          const island = [first];
          pending.delete(first);
          for (const member of island) {
            for (const h of member.handles) world.narrowPhase.contactPairsWith(h, other => {
              const neighbour = byHandle.get(other);
              if (neighbour && pending.delete(neighbour)) island.push(neighbour);
            });
          }
          if (island.every(e => e.quiet >= 30)) {
            for (const { body } of island) if (!body.isSleeping()) body.sleep();
          }
        }
      }
      // Once all releases and external loads are over, a sleeping world has
      // no further inputs. Playback still needs a pose at every remaining tick.
      if (frame >= last && pulls.every(p => frame >= p.endFrame) && (scene.wind.intensity === 0 || frame >= scene.wind.endFrame) &&
          bodies.every(({ body, anchored }) => anchored || body.isSleeping())) {
        for (const { piece } of bodies) {
          const lastPose = piece.frames.at(-1)!;
          for (let tick = frame + 1; tick < track.frameCount; tick++) piece.frames.push(lastPose);
        }
        break;
      }
    }
    return collapseTrackSchema.parse(track);
  } finally {
    events.free();
    world.free();
  }
}
