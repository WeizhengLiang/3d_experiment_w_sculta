import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, it, onTestFinished } from 'vitest';
import input from '../../../assets/bake/case1.json';
import diorama from '../../../content/dioramas/pump-house.json';
import preview from '../physics/fixtures/pump-house.json';
import { collapseTrackSchema } from '../../../src/physics/track';
import { boardTop } from '../../../tools/fracture/board';
import { impactStats, unstruckWakes } from '../../../tools/fracture/events';
import type { Trace } from '../../../tools/fracture/impacts';
import { film } from '../../../tools/fracture/film';
import { loadScene } from '../../../tools/fracture/mesh';

const track = collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/case1.json', 'utf8')));
let result: Awaited<ReturnType<typeof film>>;

beforeAll(async () => {
  result = await film(track, input, await loadScene('public/assets/pieces/pump-house.glb'));
}, 120_000);

it('keeps the rendered meshes above the floor throughout the film', () => {
  expect(result.ground.value, JSON.stringify(result.ground)).toBeLessThanOrEqual(0.010);
  expect(result.groundRun.value, JSON.stringify(result.groundRun)).toBeLessThanOrEqual(3);
});

it('limits transient and sustained penetration of every pair of hulls', () => {
  expect(result.pair.value, JSON.stringify(result.pair)).toBeLessThanOrEqual(0.010);
  expect(result.pairRun.value, JSON.stringify(result.pairRun)).toBeLessThanOrEqual(3);
});

it('settles every shard on the salt surface in both the game and the physics preview', () => {
  expect(result.unsettled).toEqual([]);
  for (const manifest of [diorama, preview]) {
    const top = boardTop(manifest);
    for (const axis of ['x', 'z'] as const) {
      expect(result.finalBounds.min[axis]).toBeGreaterThanOrEqual(top.min[axis]);
      expect(result.finalBounds.max[axis]).toBeLessThanOrEqual(top.max[axis]);
    }
  }
});

it('limits ground spin and reports audible impacts', () => {
  expect.soft(result.spin.value, JSON.stringify(result.spin)).toBeLessThanOrEqual(20);
  expect(Math.min(...track.impacts.map(i => i.speed))).toBeGreaterThanOrEqual(0.3);
});

it('replays byte for byte, only wakes after a strike and limits repeated impacts', () => {
  const dir = mkdtempSync(join(tmpdir(), 'case1-film-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'track.json'), diagnostic = join(dir, 'trace.json');
  execFileSync(process.execPath, ['tools/fracture/record.mjs', 'assets/bake/case1.json', path, diagnostic]);
  expect(readFileSync(path).equals(readFileSync('public/assets/tracks/case1.json'))).toBe(true);
  const trace: Trace = JSON.parse(readFileSync(diagnostic, 'utf8'));
  expect(trace.impacts.map(e => [e.frame, e.speed])).toEqual(track.impacts.map(e => [e.frame, e.speed]));
  expect(trace.impacts.length).toBeGreaterThan(0);
  const stats = impactStats(track, trace);
  expect.soft(trace.peakSpin.value, JSON.stringify(trace.peakSpin)).toBeLessThanOrEqual(30);
  expect.soft(stats.maxRate).toBeLessThanOrEqual(3);
  expect.soft(stats.restingPairs).toEqual([]);
  expect.soft(unstruckWakes(result.wakes, trace)).toEqual([]);
}, 600_000); // A full re-recording: about 90 s locally and up to 270 s on a CI runner.

it('limits spin in flight and on contact and never alternates between two poses', () => {
  expect.soft(result.allSpin.value, JSON.stringify(result.allSpin)).toBeLessThanOrEqual(30);
  expect.soft(result.alternations).toEqual([]);
});

it('limits travel along the ground and fixed solids to 0.5 m within 15 degrees of orientation', () => {
  expect(result.slide.value, JSON.stringify(result.slide)).toBeLessThanOrEqual(0.5);
});
