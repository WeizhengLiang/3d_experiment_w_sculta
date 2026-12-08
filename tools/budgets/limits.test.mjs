import assert from 'node:assert/strict';
import { test } from 'node:test';
import { byteFailures, readLimits } from './limits.mjs';

const bar = `
| First visit to the title | ≤ 0.5 MB transferred, ≤ 2 s on a 40 Mbps line |
| First visit to play case 1 | ≤ 2 MB transferred, ≤ 8 s |
| Returning visit to the title | ≤ 1 s |
`;

test('each cold byte cap admits equality and rejects one extra byte', () => {
  const limits = readLimits(bar);
  assert.equal(limits.mbps, 40);
  assert.deepEqual(byteFailures(limits, { title: 500_000, case1: 2_000_000 }), []);
  assert.deepEqual(byteFailures(limits, { title: 500_001, case1: 2_000_000 }), ['title']);
  assert.deepEqual(byteFailures(limits, { title: 500_000, case1: 2_000_001 }), ['case1']);
});

test('a missing or unrecognised budget fails closed', () => {
  assert.throws(() => readLimits(bar.replace('MB transferred', 'MiB transferred')));
  assert.throws(() => readLimits(bar.replace('40 Mbps', '40 GB/s')));
});
