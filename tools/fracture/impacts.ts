import type rapier from '@dimforge/rapier3d-deterministic-compat';
import type { CollapseTrack } from '../../src/physics/track';
import { cm } from './colliders';

export type Trace = {
  peakSpin: { value: number; frame: number; subject: string };
  strikes: { frame: number; receiver: string; striker: string; via?: string }[];
  impacts: { frame: number; pair: string[]; speed: number }[];
};
type V = { x: number; y: number; z: number };
type Source = { body: rapier.RigidBody; handles: number[]; quiet: number; piece: { id: string }; material: CollapseTrack['breaks'][number]['material'] };
const zero = { x: 0, y: 0, z: 0 };
function snapshot(body: rapier.RigidBody) {
  return { center: body.worldCom(), linear: body.linvel(), angular: body.angvel() };
}
function atPoint(state: ReturnType<typeof snapshot> | undefined, p: V) {
  if (!state) return zero;
  const { center, linear, angular } = state;
  const x = p.x - center.x, y = p.y - center.y, z = p.z - center.z;
  return { x: linear.x + angular.y * z - angular.z * y,
    y: linear.y + angular.z * x - angular.x * z, z: linear.z + angular.x * y - angular.y * x };
}

// Collision events are per convex cell. Coalesce by rigid body (including the
// individual fixed solids) and retain the strongest new contact in each tick.
export function impactRecorder(world: rapier.World, track: CollapseTrack, bodies: Source[],
  byHandle: Map<number, Source>, fixed: Map<number, string>, trace?: Trace) {
  const before = new Map<Source, ReturnType<typeof snapshot>>();
  const recent = new Map<string, number[]>();
  const candidates = new Map<string, { source: Source; pair: string[]; at: V; speed: number }>();
  const strikes = new Map<string, Omit<Trace['strikes'][number], 'frame'>>();
  const resting = (entry: Source | undefined) => {
    const state = entry && before.get(entry);
    return !state || (Math.hypot(state.linear.x, state.linear.y, state.linear.z) < 0.02 * cm &&
      Math.hypot(state.angular.x, state.angular.y, state.angular.z) < 0.5);
  };
  const quiet = (entry: Source | undefined) =>
    !entry || !entry.body.isDynamic() || entry.quiet >= 30;

  // Follow actual solver impulses through the pile. The approaching body
  // must already be moving. For an intermediate link, both bodies must gain
  // velocity towards the receiver at the loaded contact in this substep.
  function closingOn(receiver: Source, visited = new Set<Source>()): { striker: string; via?: string } | undefined {
    visited.add(receiver);
    const intermediates = new Set<Source>();
    let hit: { striker: string } | undefined;
    for (const h of receiver.handles) {
      if (hit) break;
      world.narrowPhase.contactPairsWith(h, other => {
        const b = byHandle.get(other);
        if (!b || visited.has(b) || hit) return;
        world.contactPair(world.getCollider(h), world.getCollider(other), (m, flipped) => {
          let impulse = 0;
          for (let i = 0; i < m.numContacts(); i++) impulse += m.contactImpulse(i);
          if (!(impulse > 0)) return;
          const n = m.normal(), sign = flipped ? 1 : -1;
          const toward = (v: V) => sign * (v.x * n.x + v.y * n.y + v.z * n.z) / cm;
          for (let i = 0; i < m.numSolverContacts(); i++) {
            const at = m.solverContactPoint(i);
            if (!at) continue;
            const incident = toward(atPoint(before.get(b), at));
            const initial = toward(atPoint(before.get(receiver), at));
            if (!resting(b) && incident > 0.001 && incident - initial > 0.001) {
              hit = { striker: b.piece.id };
              break;
            }
            const received = toward(receiver.body.velocityAtPoint(at)) - initial;
            const transmitted = toward(b.body.velocityAtPoint(at)) - incident;
            if (received > 0.001 && transmitted > 0.001) intermediates.add(b);
          }
        });
      });
    }
    if (hit) return hit;
    for (const b of intermediates) {
      if (visited.has(b)) continue;
      const upstream = closingOn(b, visited);
      if (upstream) return { striker: upstream.striker, via: [upstream.via, b.piece.id].filter(Boolean).join(' → ') };
    }
  }
  return {
    beforeStep() {
      for (const entry of bodies) before.set(entry, snapshot(entry.body));
    },
    // A rolling fragment can strike through a manifold that already existed
    // in the previous substep. Check the impulse and the incoming velocity
    // of the other fragment at the contact before attributing a wake to it.
    persistentStrikes() {
      if (!trace) return;
      for (const receiver of bodies) {
        if (receiver.quiet < 29 || receiver.body.isSleeping()) continue;
        const at = receiver.body.velocityAtPoint(receiver.body.translation());
        const w = receiver.body.angvel();
        if (Math.hypot(at.x, at.y, at.z) < 0.015 * cm && Math.hypot(w.x, w.y, w.z) < 0.35) continue;
        const hit = closingOn(receiver);
        if (hit) strikes.set(receiver.piece.id, { receiver: receiver.piece.id, ...hit });
      }
    },
    contact(h1: number, h2: number, started: boolean) {
      if (!started) return;
      const a = byHandle.get(h1), b = byHandle.get(h2);
      const source = a?.body.isDynamic() ? a : b;
      if (!source?.body.isDynamic()) return;
      const pair = [a?.piece.id ?? fixed.get(h1)!, b?.piece.id ?? fixed.get(h2)!].sort();
      const key = JSON.stringify(pair);
      const bothResting = (resting(a) && resting(b)) || (quiet(a) && quiet(b));
      world.contactPair(world.getCollider(h1), world.getCollider(h2), (m, flipped) => {
        const n = m.normal();
        for (let i = 0; i < m.numSolverContacts(); i++) {
          const at = m.solverContactPoint(i);
          if (!at) continue;
          const va = atPoint(a && before.get(a), at), vb = atPoint(b && before.get(b), at);
          const sign = flipped ? -1 : 1;
          const speed = sign * ((va.x - vb.x) * n.x + (va.y - vb.y) * n.y + (va.z - vb.z) * n.z) / cm;
          if (trace && a && b && speed > 0.02) {
            if (sign * (va.x * n.x + va.y * n.y + va.z * n.z) > 0.02 * cm) {
              strikes.set(key + 'a', { receiver: b.piece.id, striker: a.piece.id });
            }
            if (-sign * (vb.x * n.x + vb.y * n.y + vb.z * n.z) > 0.02 * cm) {
              strikes.set(key + 'b', { receiver: a.piece.id, striker: b.piece.id });
            }
          }
          if (bothResting || speed < 0.3 || speed <= (candidates.get(key)?.speed ?? 0)) continue;
          candidates.set(key, { source, pair, speed, at });
        }
      });
    },
    flush(frame: number) {
      for (const strike of strikes.values()) trace?.strikes.push({ frame, ...strike });
      strikes.clear();
      for (const [key, { source, pair, speed, at }] of candidates) {
        const window = (recent.get(key) ?? []).filter(f => f > frame - track.fps);
        if (window.length >= 3) continue;
        recent.set(key, [...window, frame]);
        track.impacts.push({ frame, objectId: source.piece.id, material: source.material, speed,
          at: [at.x / cm, at.y / cm, at.z / cm] });
        trace?.impacts.push({ frame, pair, speed });
      }
      candidates.clear();
    },
  };
}
