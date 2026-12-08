import rapier from '@dimforge/rapier3d-deterministic-compat';
import { collapseTrackSchema, type CollapseTrack, type Pose } from '../../src/physics/track';
import { StormWind } from '../../src/world/wind';
import { sceneSchema } from './scene';
import { settle } from './settle';

import { cm, colliders } from './colliders';

const dt = 1 / 60;
const origin = { x: 0, y: 0, z: 0 };
const density = { metal: 7.8, clay: 1.8, wood: 0.6, cloth: 1, salt: 2.2 };

export async function record(input: unknown): Promise<CollapseTrack> {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const world = new rapier.World({ x: 0, y: -9.81 * cm, z: 0 });
  const events = new rapier.EventQueue(true);
  try {
    world.lengthUnit = cm;
    world.integrationParameters.normalizedAllowedLinearError = 0.00025;
    world.integrationParameters.normalizedPredictionDistance = 0.001;
    world.numSolverIterations = 8;
    world.integrationParameters.numInternalPgsIterations = 2;
    const wind = new StormWind();
    wind.reset(scene.wind.direction, scene.wind.seed);
    // The rough apron arrests sliding fragments when they leave the stone plinth.
    world.createCollider(rapier.ColliderDesc.cuboid(50 * cm, cm, 50 * cm).setTranslation(0, -cm, 0)
      .setFriction(0.84).setFrictionCombineRule(rapier.CoefficientCombineRule.Max));
    for (const solid of scene.solids) {
      for (const desc of colliders(solid)) world.createCollider(desc.setFriction(0.32));
    }

    const breaks = scene.breaks.map(g => ({ ...g, pieces: g.pieces.map(p => ({
      id: p.id, halfExtents: p.halfExtents, innerFaces: p.innerFaces, frames: [p.pose],
    })) }));
    const track: CollapseTrack = { version: 1, fps: 60, frameCount: scene.frameCount, breaks, impacts: [] };
    const bodies = scene.breaks.flatMap((group, g) => group.pieces.map((piece, i) => {
      const [x, y, z, qx, qy, qz, w] = piece.pose;
      const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x * cm, y * cm, z * cm)
        .setRotation({ x: qx, y: qy, z: qz, w }).setCcdEnabled(true).setAngularDamping(1.5).setLinearDamping(0.65));
      const handles = colliders(piece).map(desc => world.createCollider(desc.setDensity(density[group.material])
        .setFriction(0.32).setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS), body).handle);
      const broadPanel = group.material === 'clay' || group.objectId === 'roof';
      return { body, handles, frame: group.breakFrame, piece: breaks[g].pieces[i], material: group.material,
        drag: broadPanel ? 3.6 : group.material === 'wood' ? 1.35 : 0.65, velocity: origin };
    }));
    const byHandle = new Map(bodies.flatMap(b => b.handles.map(h => [h, b] as const)));
    const substeps = 3;
    world.timestep = dt / substeps;
    const beam = scene.breaks.find(g => g.objectId === 'mainBeam')!;
    for (let frame = 0; frame < track.frameCount; frame++) {
      if (frame > 0) {
        const previous = frame - 1;
        // Soft initial contacts let the fitted joints unload. Stiffen over the
        // next half second to support the full weight of the settled pile.
        world.integrationParameters.contact_natural_frequency =
          20 + 160 * Math.min(1, Math.max(0, (previous - beam.breakFrame - 4) / 30));
        const active = previous >= scene.wind.startFrame && previous < scene.wind.endFrame;
        wind.advance(previous * dt, active ? scene.wind.intensity : 0, dt);
        for (const entry of bodies) {
          const { body } = entry;
          if (!body.isDynamic()) continue;
          const p = body.translation(), v = body.linvel();
          const [wx, wy, wz] = wind.sample([p.x / cm, p.y / cm, p.z / cm]);
          if (wx || wy || wz) {
            const exposure = Math.min(1, Math.max(0.05, (p.y / cm - 0.15) / 1.7));
            const gust = Math.min(1, Math.max(0, (frame - scene.wind.startFrame) / 18));
            const scale = exposure * gust * body.mass() * cm * dt * entry.drag;
            const height = entry.material === 'clay' ? 0.48 : 0.02;
            body.applyImpulseAtPoint({ x: (wx - v.x / cm) * scale, y: wy * scale, z: (wz - v.z / cm) * scale },
              { x: p.x, y: p.y + height * cm, z: p.z }, true);
          }
          entry.velocity = body.linvel();
        }
        const struck = new Set<string>();
        for (let sub = 0; sub < substeps; sub++) {
          world.step(events);
          events.drainCollisionEvents((h1, h2, started) => {
            if (!started) return;
            const a = byHandle.get(h1), b = byHandle.get(h2);
            const moving = a?.body.isDynamic() ? a : b;
            if (!moving?.body.isDynamic()) return;
            const pair = [a?.piece.id ?? 'fixed', b?.piece.id ?? 'fixed'].sort().join('/');
            if (struck.has(pair)) return;
            const va = a?.velocity ?? origin, vb = b?.velocity ?? origin;
            const speed = Math.hypot(va.x - vb.x, va.y - vb.y, va.z - vb.z) / cm;
            if (!speed) return;
            struck.add(pair);
            let p = moving.body.translation();
            world.contactPair(world.getCollider(h1), world.getCollider(h2), manifold => {
              if (manifold.numSolverContacts()) p = manifold.solverContactPoint(0) ?? p;
            });
            track.impacts.push({ frame, objectId: moving.piece.id, material: moving.material,
              speed, at: [p.x / cm, p.y / cm, p.z / cm] });
          });
        }
      }
      for (const { body, frame: release, piece } of bodies) {
        if (frame === release) body.setBodyType(rapier.RigidBodyType.Dynamic, true);
        if (frame <= release) continue;
        const p = body.translation(), q = body.rotation();
        const pose: Pose = [p.x / cm, p.y / cm, p.z / cm, q.x, q.y, q.z, q.w];
        piece.frames.push(pose);
      }
    }
    settle(track, scene, world);
    return collapseTrackSchema.parse(track);
  } finally {
    events.free();
    world.free();
  }
}
