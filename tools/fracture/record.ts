import rapier from '@dimforge/rapier3d-deterministic-compat';
import { Quaternion } from 'three';
import type { z } from 'zod';
import { collapseTrackSchema, type CollapseTrack, type RecordedBreak, type Pose } from '../../src/physics/track';
import { StormWind } from '../../src/world/wind';
import { sceneSchema } from './scene';
import { settle } from './settle';
import { cm, colliders } from './colliders';

const dt = 1 / 60;
const origin = { x: 0, y: 0, z: 0 };
const density = { metal: 7.8, clay: 1.8, wood: 0.6, cloth: 1, salt: 2.2 };

type Scene = z.infer<typeof sceneSchema>;
type Group = Scene['breaks'][number];
const hardware = (g: Group) => g.material === 'metal' && g.objectId !== 'roof';

// Effective wind response of the broad plates, round fittings and timbers.
// Crosswind coefficients describe the flow diverted around the front joint.
function windLoad(group: Group) {
  switch (group.objectId) {
    case 'roof': return { drag: 3.6, side: 0 };
    case 'mainBeam': return { drag: 2, side: 0.5 };
    case 'boltPlate': return { drag: 0.71, side: 0 };
    case 'keeperBolt': return { drag: 1.301, side: 0.31 };
  }
  if (group.material === 'wood') return { drag: 1.35, side: 0.5 };
  return { drag: group.material === 'clay' ? 3.6 : 0.65, side: 0 };
}

// Loose fittings take contacts from the moving frame. Replay the structural
// solve at the same interpolated poses that the player draws between ticks.
function recordPass(scene: Scene, groups: Group[], structure: RecordedBreak[]) {
  const world = new rapier.World({ x: 0, y: -9.81 * cm, z: 0 });
  const events = new rapier.EventQueue(true);
  try {
    world.lengthUnit = cm;
    world.integrationParameters.normalizedAllowedLinearError = 0.00025;
    world.integrationParameters.normalizedPredictionDistance = 0.001;
    world.numSolverIterations = 5;
    world.integrationParameters.numInternalPgsIterations = 1;
    const wind = new StormWind();
    wind.reset(scene.wind.direction, scene.wind.seed);
    // The rough apron arrests sliding fragments when they leave the stone plinth.
    const ground = world.createCollider(rapier.ColliderDesc.cuboid(50 * cm, cm, 50 * cm).setTranslation(0, -cm, 0)
      .setFriction(0.84).setFrictionCombineRule(rapier.CoefficientCombineRule.Max));
    for (const solid of scene.solids) {
      for (const desc of colliders(solid)) world.createCollider(desc.setFriction(0.7));
    }

    const shapes = new Map(scene.breaks.flatMap(g => g.pieces).map(p => [p.id, p]));
    const obstacles = structure.flatMap(group => group.pieces.map(piece => {
      const [x, y, z, qx, qy, qz, w] = piece.frames[0];
      const body = world.createRigidBody(rapier.RigidBodyDesc.kinematicPositionBased()
        .setTranslation(x * cm, y * cm, z * cm).setRotation({ x: qx, y: qy, z: qz, w }));
      const handles = colliders(shapes.get(piece.id)!).map(desc => world.createCollider(desc.setFriction(0.12), body).handle);
      return { body, piece, handles, frame: group.breakFrame };
    }));
    const breaks = groups.map(g => ({ ...g, pieces: g.pieces.map(p => ({
      id: p.id, halfExtents: p.halfExtents, innerFaces: p.innerFaces, frames: [p.pose],
    })) }));
    const track: CollapseTrack = { version: 1, fps: 60, frameCount: scene.frameCount, breaks, impacts: [] };
    const bodies = groups.flatMap((group, g) => group.pieces.map((piece, i) => {
      const [x, y, z, qx, qy, qz, w] = piece.pose;
      const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(x * cm, y * cm, z * cm)
        .setRotation({ x: qx, y: qy, z: qz, w }).setCcdEnabled(true).setAngularDamping(1.5).setLinearDamping(0.65));
      const handles = colliders(piece).map(desc => world.createCollider(desc.setDensity(group.objectId === 'roof' ? 1 : density[group.material])
        .setFriction(hardware(group) ? 0.2 : 0.12).setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS), body).handle);
      return { body, handles, frame: group.breakFrame, piece: breaks[g].pieces[i], material: group.material,
        objectId: group.objectId, velocity: origin, loose: hardware(group), ...windLoad(group) };
    }));
    const byHandle = new Map(bodies.flatMap(b => b.handles.map(h => [h, b] as const)));
    const supports = new Map(obstacles.flatMap(b => b.handles.map(h => [h, b] as const)));
    const qa = new Quaternion(), qb = new Quaternion();
    const substeps = 2;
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
            const gustFrame = frame - scene.wind.startFrame;
            const gust = Math.min(1, Math.max(0, gustFrame / 18));
            const tail = Math.max(0.16, Math.min(1, 1 - (gustFrame - 95) / 8));
            // A final gust sweeps loose hardware across the exposed apron.
            const apron = entry.loose ? 1.75 * Math.min(1, Math.max(0, (frame - scene.wind.endFrame + 35) / 8)) : 0;
            const faceAreaFactor = entry.objectId === 'boltPlate' ? 1.8 : 1;
            const scale = Math.max(tail * exposure, apron * faceAreaFactor) * gust * body.mass() * cm * dt * entry.drag;
            const height = entry.material === 'clay' ? 0.48 : 0.02;
            // Uplift unloads the folded roof. The exposed front timbers also
            // catch air spilling around the eave toward the apron.
            const lift = entry.objectId === 'roof' ? 0.5 * Math.abs(wx) : 0;
            // As the long beam drops through slower air below the eave,
            // broadside drag dissipates its horizontal speed.
            const damping = entry.objectId === 'mainBeam' ? 0.645 * Math.max(0, -v.y / cm) * (1 - exposure) : 0;
            const braking = body.mass() * cm * dt * damping;
            const side = entry.material === 'wood' && p.z / cm <= 0.9 ? 0 : entry.side;
            const cross = wx * side * Math.max(-1, Math.min(1, p.z / cm));
            const verticalDrag = entry.loose ? 1.4 * v.y / cm : 0;
            body.applyImpulseAtPoint({
              x: (wx - v.x / cm) * scale - braking * v.x / cm,
              y: (wy + lift - verticalDrag) * scale,
              z: (wz + cross - v.z / cm) * scale - braking * v.z / cm,
            },
              { x: p.x, y: p.y + height * cm, z: p.z }, true);
          }
          entry.velocity = body.linvel();
        }
        const struck = new Set<string>();
        for (let sub = 0; sub < substeps; sub++) {
          const t = (sub + 1) / substeps;
          for (const { body, piece, frame: release } of obstacles) {
            if (frame <= release) continue;
            const a = piece.frames[previous - release], b = piece.frames[frame - release];
            if (a.every((v, i) => v === b[i])) continue;
            body.setNextKinematicTranslation({
              x: (a[0] + t * (b[0] - a[0])) * cm, y: (a[1] + t * (b[1] - a[1])) * cm,
              z: (a[2] + t * (b[2] - a[2])) * cm,
            });
            body.setNextKinematicRotation(qa.fromArray(a, 3).slerp(qb.fromArray(b, 3), t));
          }
          world.step(events);
          events.drainCollisionEvents((h1, h2, started) => {
            if (!started) return;
            const a = byHandle.get(h1), b = byHandle.get(h2);
            const moving = a?.body.isDynamic() ? a : b;
            if (!moving?.body.isDynamic()) return;
            // A fast timber striking the loose salt on the front apron digs in
            // and sheds its rolling momentum as it tips onto its side.
            if (moving.material === 'wood' && (h1 === ground.handle || h2 === ground.handle)
              && moving.body.translation().z > 0 && Math.hypot(moving.velocity.x, moving.velocity.z) > 3 * cm) {
              moving.body.setLinearDamping(30);
              moving.body.setAngularDamping(10);
            }
            const supportA = supports.get(h1), supportB = supports.get(h2);
            const pair = [a?.piece.id ?? supportA?.piece.id ?? 'fixed', b?.piece.id ?? supportB?.piece.id ?? 'fixed'].sort().join('/');
            if (struck.has(pair)) return;
            const va = a?.velocity ?? supportA?.body.linvel() ?? origin, vb = b?.velocity ?? supportB?.body.linvel() ?? origin;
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
    return track;
  } finally {
    events.free();
    world.free();
  }
}

export async function record(input: unknown): Promise<CollapseTrack> {
  const scene = sceneSchema.parse(input);
  await rapier.init();
  const structure = recordPass(scene, scene.breaks.filter(g => !hardware(g)), []);
  const fittings = recordPass(scene, scene.breaks.filter(hardware), structure.breaks);
  const groups = new Map([...structure.breaks, ...fittings.breaks].map(g => [g.objectId, g]));
  const track = { ...structure, breaks: scene.breaks.map(g => groups.get(g.objectId)!),
    impacts: [...structure.impacts, ...fittings.impacts].sort((a, b) => a.frame - b.frame) };
  const world = new rapier.World(origin);
  try {
    settle(track, scene, world);
    return collapseTrackSchema.parse(track);
  } finally { world.free(); }
}
