// node --test tools/capture/ffmpeg.test.mjs
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { encoder } from './ffmpeg.mjs';

/** Puts a shell script in ffmpeg's place. It finds the output file in $file. */
function fake(t, script) {
  const folder = mkdtempSync(join(tmpdir(), 'salt-ffmpeg-'));
  writeFileSync(join(folder, 'ffmpeg'), `#!/bin/sh\nfor file; do :; done\n${script}\n`);
  chmodSync(join(folder, 'ffmpeg'), 0o755);
  const path = process.env.PATH;
  process.env.PATH = `${folder}:${path}`;
  t.after(() => {
    process.env.PATH = path;
    rmSync(folder, { recursive: true });
  });
  return join(folder, 'take.mp4');
}

test('a film gets its name when ffmpeg has finished it', async t => {
  const file = fake(t, 'cat > "$file"');
  const film = encoder([], file);
  await film.write('frame 1, ');
  await film.write('frame 2');
  assert.ok(!existsSync(file));
  await film.finish();
  assert.equal(readFileSync(file, 'utf8'), 'frame 1, frame 2');
});

test('ffmpeg killed while it finishes the file is a failure, not a film', async t => {
  const file = fake(t, 'cat > "$file"; kill -KILL $$');
  const film = encoder([], file);
  await film.write('frame');
  await assert.rejects(film.finish(), /SIGKILL/);
  assert.ok(!existsSync(file));
});

test('a frame that ffmpeg did not take reports how ffmpeg ended, not the broken pipe', async t => {
  const frame = Buffer.alloc(4 << 20); // More than a pipe holds.
  await assert.rejects(encoder([], fake(t, 'kill -TERM $$')).write(frame), /SIGTERM/);
  await assert.rejects(encoder([], fake(t, 'exit 3')).write(frame), /code 3/);
  await assert.rejects(encoder([], fake(t, 'exit 0')).write(frame), /stopped reading/);
});
