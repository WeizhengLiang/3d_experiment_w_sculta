import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';

it('two independent Node bakes reproduce the shipped wind collapse byte for byte', () => {
  const dir = mkdtempSync(join(tmpdir(), 'salt-bake-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  const bytes = ['one', 'two'].map(name => {
    const path = join(dir, name + '.json');
    execFileSync(process.execPath, ['tools/bake/record.ts', 'tools/bake/test-scene.json', path]);
    return readFileSync(path);
  });
  const hashes = bytes.map(data => createHash('sha256').update(data).digest('hex'));
  console.info('Independent bake SHA-256', ...hashes);
  expect(hashes[0]).toEqual(hashes[1]);
  expect(bytes[0].equals(bytes[1])).toBe(true);
  expect(bytes[0].equals(readFileSync('public/assets/tracks/test/track.json'))).toBe(true);
  const track = collapseTrackSchema.parse(JSON.parse(bytes[0].toString()));
  const top = track.breaks[0].pieces.at(-1)!;
  expect(top.frames.length).toBe(track.frameCount - track.breaks[0].breakFrame);
  expect(top.frames.at(-1)![0] - top.frames[0][0]).toBeGreaterThan(0.5);
  expect(track.impacts.some(e => e.speed > 1)).toBe(true);
});
