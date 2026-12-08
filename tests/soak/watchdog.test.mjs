import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FrameWatchdog } from '../../src/core/errors.ts';

test('a visible play interval over ten seconds reports once, even if frames stop', () => {
  const hangs = [];
  const guard = new FrameWatchdog(ms => hangs.push(ms));
  guard.reset(0);
  guard.check(10_000);
  assert.deepEqual(hangs, []);
  guard.check(10_001);
  guard.check(11_000);
  guard.frame(12_000);
  assert.deepEqual(hangs, [10_001]);
  guard.frame(23_000);
  assert.deepEqual(hangs, [10_001, 11_000]);
});

test('loading and background time do not count toward the next frame deadline', () => {
  const hangs = [];
  const guard = new FrameWatchdog(ms => hangs.push(ms));
  guard.reset(0);
  guard.reset();
  guard.check(15_000);
  guard.frame(30_000);
  guard.reset(50_000);
  guard.frame(50_016);
  guard.frame(60_016);
  assert.deepEqual(hangs, []);
});

test('a restart while watching moves the deadline, and an unwatched guard stays unwatched', () => {
  const hangs = [];
  const guard = new FrameWatchdog(ms => hangs.push(ms));
  assert.equal(guard.watching(), false);
  guard.reset(0);
  assert.equal(guard.watching(), true);
  // A test-hook step that took 12 s restarts the deadline instead of reporting a hang.
  guard.reset(12_000);
  guard.check(15_000);
  assert.deepEqual(hangs, []);
  guard.reset();
  assert.equal(guard.watching(), false);
});
