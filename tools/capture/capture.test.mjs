// node --test tools/capture/capture.test.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { cases, output, select, walks } from './screens.mjs';
import { duration, schedule, takes } from './takes.mjs';

const ticks = frames => frames.reduce((sum, { seconds, speed }) => sum + seconds * 60 * speed, 0);

test('a quarter-speed part advances the game by a quarter of a tick a frame', () => {
  const frames = schedule({ parts: [{ seconds: 1 }, { seconds: 2, speed: 0.25 }] }, 60);
  assert.equal(frames.length, 180);
  assert.equal(ticks(frames.slice(0, 60)), 60);
  assert.equal(ticks(frames.slice(60)), 30);
  assert.equal(ticks(frames), ticks(schedule({ parts: [{ seconds: 1 }, { seconds: 2, speed: 0.25 }] }, 30)));
});

test('camera rates are per film second, whatever the speed or the frame rate', () => {
  for (const fps of [30, 60]) for (const speed of [1, 0.25]) {
    const frames = schedule({ parts: [{ seconds: 2, speed, yaw: 5, zoom: 0.5 }] }, fps);
    assert.ok(Math.abs(frames.reduce((sum, { yaw }) => sum + yaw, 0) - 10) < 1e-9);
    assert.ok(Math.abs(frames.reduce((product, { zoom }) => product * zoom, 1) - 0.25) < 1e-9);
  }
});

test('each cue plays once, on the frame its time names', () => {
  const frames = schedule({ parts: [{ seconds: 1 }, { seconds: 1, cues: [{ at: 0, glow: 'a' }, { at: 0.5, glow: 'b' }] }] }, 60);
  assert.deepEqual(frames.flatMap(({ cues }, i) => cues.map(cue => [i, cue.glow])), [[60, 'a'], [90, 'b']]);
  assert.throws(() => schedule({ parts: [{ seconds: 1, cues: [{ at: 1, glow: 'late' }] }] }, 60), /outside/);
});

test('a film frame rate must divide the 60 Hz clock and stay within its five catch-up ticks', () => {
  for (const fps of [24, 10, 120, 0, NaN]) assert.throws(() => schedule({ parts: [{ seconds: 1 }] }, fps), /Film at/);
});

test('the trailer runs 60 to 90 seconds and includes a quarter-speed collapse', () => {
  const total = takes.reduce((sum, take) => sum + duration(take), 0);
  assert.ok(total >= 60 && total <= 90, `${total} s`);
  assert.ok(takes.some(take => take.scene === 'storm' && take.parts.some(part => part.speed === 0.25)));
  assert.equal(new Set(takes.map(take => take.name)).size, takes.length);
});

test('docs/trailer-plan.md lists the takes in cut order with their lengths', () => {
  const plan = readFileSync(new URL('../../docs/trailer-plan.md', import.meta.url), 'utf8');
  const rows = [...plan.matchAll(/^\| \d+ \| [\d:–-]+ \| (\d+) s \| `([\w-]+)` \|/gm)].map(([, seconds, name]) => [name, Number(seconds)]);
  assert.deepEqual(rows, takes.map(take => [take.name, duration(take)]));
});

test('the screens cover every state that a player can stop on', () => {
  const names = walks.flatMap(walk => walk.shots);
  assert.equal(new Set(names).size, names.length);
  for (const screen of ['title', 'settings', 'hub', 'intro', 'storm', 'investigate', 'dialogue', 'notebook', 'board',
    'pause', 'result', 'ending', 'credits']) {
    assert.ok(names.some(name => name.split('-').includes(screen)), screen);
  }
  for (const { id } of cases) assert.ok(names.includes(id + '-storm') && names.includes('ending-' + id), id);
});

test('a name selects its screens, and an unknown name is refused', () => {
  assert.deepEqual(select(['pump-house-board', 'title']), ['title', 'pump-house-board']);
  assert.ok(select(['pump-house']).length > 5);
  assert.equal(select([]).length, walks.flatMap(walk => walk.shots).length);
  assert.throws(() => select(['pump-hose']), /pump-hose/);
});

test('git ignores the output folder', () => {
  assert.match(execFileSync('git', ['check-ignore', output + 'shots/title-hud.png'], { encoding: 'utf8' }), /captures/);
});
