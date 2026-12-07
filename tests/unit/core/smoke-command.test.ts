import { execFile } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it('can list smoke tests without downloading a browser', async () => {
  const cache = await mkdtemp(join(tmpdir(), 'salt-browsers-'));
  try {
    await promisify(execFile)('npm', ['run', 'test:smoke', '--', '--list'], {
      env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: cache, PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:9' },
    });
    expect(await readdir(cache)).toEqual([]);
  } finally {
    await rm(cache, { recursive: true, force: true });
  }
}, 30_000);
