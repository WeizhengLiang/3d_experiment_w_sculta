import { Quaternion, Vector3 } from 'three';
import rapier from '@dimforge/rapier3d-deterministic-compat';
import { collapseTrackSchema, type CollapseTrack, type Pose } from '../../src/physics/track';
import { StormWind } from '../../src/world/wind';
import { sceneSchema } from './scene';
import { positionConstraints } from './constraints';
import { cm, colliders } from './colliders';
import { impactRecorder, type Trace } from './impacts';

const dt = 1 / 60;
// The diffuse part of the gust reaches all faces. The directional part sees
// the silhouette of the rotating fragment along the wind-relative velocity.
const diffuseShare = 0.7;
const density = { metal: 7.8, clay: 1.8, wood: 0.6, cloth: 1, salt: 2.2 };

export async function record(input: unknown, trace?: Trace): Promise<CollapseTrack> {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -9.81 * cm, z: 0 });
  const events = new rapier.EventQueue(true);
  try {
    world.lengthUnit = cm;
    world.integrationParameters.normalizedAllowedLinearError = 0.0001;
    world.integrationParameters.normalizedPredictionDistance = 0.001;
    world.integrationParameters.contact_natural_frequency = 250;
    world.numSolverIterations = 10;
    world.numInternalPgsIterations = 2;
    const wind = new StormWind();
    wind.reset(scene.wind.direction, scene.wind.seed);
    const crossX = -wind.direction[2], crossZ = wind.direction[0];
    const fixed = new Map<number, string>();
    const ground = world.createCollider(rapier.ColliderDesc.cuboid(12 * cm, cm, 12 * cm)
      .setTranslation(0, -cm, 0).setContactSkin(0.1)
      .setFriction(0.84).setFrictionCombineRule(rapier.CoefficientCombineRule.Max));
    fixed.set(ground.handle, 'ground');
    for (const solid of scene.solids) {
      for (const desc of colliders(solid)) {
        const collider = world.createCollider(desc.setContactSkin(0.035).setFriction(0.19));
        fixed.set(collider.handle, solid.id);
      }
    }
    const breaks = scene.breaks.map(g => ({ ...g, pieces: g.pieces.map(p => ({
      id: p.id, halfExtents: p.halfExtents, innerFaces: p.innerFaces, frames: [p.pose],
    })) }));
    const track: CollapseTrack = { version: 1, fps: 60, frameCount: scene.frameCount, breaks, impacts: [] };
    const bodies = scene.breaks.flatMap((group, g) => group.pieces.map((piece, i) => {
      const [x, y, z, qx, qy, qz, w] = piece.pose;
      const [thin, middle, span] = [...piece.halfExtents].sort((a, b) => a - b);
      // The broad folded metal panels enclose air. Compact fittings use solid iron density.
      const fill = group.material === 'metal' ? Math.min(1, (2 * thin / middle) ** 2) : 1;
      const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x * cm, y * cm, z * cm)
        .setRotation({ x: qx, y: qy, z: qz, w }).setCcdEnabled(true)
        .setAngularDamping(2 + 1.4 / Math.max(0.001, (span ** 2 + middle ** 2 + thin ** 2) / 3)).setLinearDamping(1.6));
      const handles = colliders(piece).map(desc => world.createCollider(desc.setDensity(density[group.material] * fill).setContactSkin(0.025)
        .setFriction(0.19).setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS), body).handle);
      // Broad-face area / volume scales inversely with thickness. Bound the
      // drag acceleration on fittings smaller than a gust eddy.
      const drag = Math.min(6, 1 / (density[group.material] * Math.max(0.12, thin)));
      return { body, handles, quiet: 0, hulls: piece.hulls, release: group.breakFrame,
        piece: breaks[g].pieces[i], drag, material: group.material };
    }));
    const project = positionConstraints(bodies, scene.solids);
    const byHandle = new Map(bodies.flatMap(b => b.handles.map(h => [h, b] as const)));
    const impacts = impactRecorder(world, track, bodies, byHandle, fixed, trace);
    const releases = scene.breaks.map(g => g.breakFrame);
    const first = Math.min(...releases), last = Math.max(...releases);
    for (let frame = first; frame < track.frameCount; frame++) {
      if (frame > first) {
        const tick = frame - 1;
        const active = tick >= scene.wind.startFrame && tick < scene.wind.endFrame && scene.wind.intensity > 0;
        wind.advance(tick * dt, active ? scene.wind.intensity : 0, dt);
        const gust = Math.max(0, Math.min(1, (tick - scene.wind.startFrame) / 48, (scene.wind.endFrame - tick) / 130));
        for (const { body, piece, drag } of bodies) {
          if (!body.isDynamic() || (!active && tick !== scene.wind.endFrame)) continue;
          body.resetForces(false);
          body.resetTorques(false);
          if (!active) continue;
          const p = body.translation();
          const height = 0.96 * piece.halfExtents[1];
          const centerOfPressure = { x: p.x, y: p.y + height * cm, z: p.z };
          const v = body.velocityAtPoint(centerOfPressure);
          const [wx, wy, wz] = wind.sample([p.x / cm, p.y / cm, p.z / cm]);
          const exposure = Math.min(1, Math.log1p(Math.max(0, p.y / cm) / 0.12) / Math.log1p(2 / 0.12));
          // A common divergent gust sweeps around the centre of the house.
          // Both the gust lane and its transverse velocity rotate with the storm.
          const lane = (crossX * p.x + crossZ * p.z) / cm;
          const side = (wx * crossZ - wz * crossX) * 0.42 * Math.tanh(lane);
          const relative = new Vector3(wx + side * crossX - v.x / cm, wy, wz + side * crossZ - v.z / cm);
          const local = relative.clone().normalize().applyQuaternion(new Quaternion().copy(body.rotation()).normalize().invert());
          const [x, y, z] = piece.halfExtents;
          const projected = Math.min(x, y, z) * (Math.abs(local.x) / x + Math.abs(local.y) / y + Math.abs(local.z) / z);
          const scale = 2.1 * exposure ** 2 * gust * body.mass() * cm * drag * (diffuseShare + (1 - diffuseShare) * projected);
          if (scale) body.addForceAtPoint(relative.multiplyScalar(scale), centerOfPressure, false);
        }
        // The fitted assembly has many simultaneous contacts in its sockets.
        const substeps = frame <= last + 1 ? 12 : 8;
        world.timestep = dt / substeps;
        for (let sub = 0; sub < substeps; sub++) {
          impacts.beforeStep();
          world.step(events);
          events.drainCollisionEvents(impacts.contact);
          if (trace) impacts.persistentStrikes();
        }
        project(frame <= last ? 0.0015 : 0.0025);
        impacts.flush(frame);
      }
      for (const entry of bodies) {
        const { body, release, piece } = entry;
        if (frame === release) body.setBodyType(rapier.RigidBodyType.Dynamic, true);
        if (frame <= release) continue;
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
      if (frame > last && bodies.some(e => e.quiet >= 30 && !e.body.isSleeping())) {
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
      if (frame >= last && (scene.wind.intensity === 0 || frame >= scene.wind.endFrame) &&
          bodies.every(({ body }) => body.isSleeping())) {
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
