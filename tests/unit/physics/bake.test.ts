import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { collapseTrackSchema } from '../../../src/physics/track';

it('bakes with the field registered by the world system and rejects an unsupported replacement', () => {
  const dir = mkdtempSync(join(tmpdir(), 'salt-world-'));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, 'src/world'), { recursive: true });
  cpSync('tools/bake', join(dir, 'tools/bake'), { recursive: true });
  for (const path of ['src/physics', 'src/core', 'node_modules']) symlinkSync(resolve(path), join(dir, path));
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  writeFileSync(join(dir, 'src/world/system.ts'), `
    import { field } from './storm-field';
    export default { init({ services }) { services.provide('wind', field); } };
  `);
  const fieldPath = join(dir, 'src/world/storm-field.ts');
  writeFileSync(fieldPath, `export const field = { reset() {}, advance() {}, sample() { return [0,0,0]; } };`);
  function bake() {
    execFileSync(process.execPath, ['tools/bake/record.ts', 'tools/bake/test-scene.json', 'track.json'],
      { cwd: dir, stdio: 'pipe' });
    return createHash('sha256').update(readFileSync(join(dir, 'track.json'))).digest('hex');
  }
  const result = bake();
  const scene = JSON.parse(readFileSync(join(dir, 'tools/bake/test-scene.json'), 'utf8'));
  scene.wind.intensity = 0;
  writeFileSync(join(dir, 'tools/bake/test-scene.json'), JSON.stringify(scene));
  expect(bake()).toBe(result);
  writeFileSync(fieldPath, 'export const field = { sample() { return [1,0,0]; } };');
  expect(bake).toThrow(/wind.*reset.*advance/i);
});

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
