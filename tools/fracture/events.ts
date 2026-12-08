import { Quaternion } from 'three';
import type { CollapseTrack } from '../../src/physics/track';
import type { Trace } from './impacts';

export function impactStats(track: CollapseTrack, trace: Trace) {
  const pieces = new Map(track.breaks.flatMap(g => g.pieces.map(p => [p.id, { p, release: g.breakFrame }] as const)));
  function resting(id: string, frame: number) {
    const body = pieces.get(id);
    if (!body || frame <= body.release) return true;
    const sample = frame - body.release;
    if (sample < 30) return false;
    for (let i = sample - 29; i <= sample; i++) {
      const a = body.p.frames[i - 1], b = body.p.frames[i];
      if (Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * track.fps >= 0.02) return false;
      const q = new Quaternion().fromArray(a, 3).normalize();
      if (q.angleTo(new Quaternion().fromArray(b, 3).normalize()) * track.fps >= 0.5) return false;
    }
    return true;
  }
  let maxRate = 0;
  const restingPairs = [], windows = new Map<string, number[]>();
  for (const { frame, pair } of trace.impacts) {
    const key = JSON.stringify(pair);
    const frames = (windows.get(key) ?? []).filter(f => f > frame - track.fps);
    frames.push(frame);
    windows.set(key, frames);
    maxRate = Math.max(maxRate, frames.length);
    if (pair.every(id => resting(id, frame - 1))) restingPairs.push({ frame, pair });
  }
  return { maxRate, restingPairs, minSpeed: Math.min(...track.impacts.map(hit => hit.speed)) };
}

export function unstruckWakes<T extends { id: string; frame: number }>(wakes: T[], trace: Trace) {
  return wakes.filter(w => !trace.strikes.some(s =>
    s.receiver === w.id && s.frame >= w.frame - 1 && s.frame <= w.frame));
}
