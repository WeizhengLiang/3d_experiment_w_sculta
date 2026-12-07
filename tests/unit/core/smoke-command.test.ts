import { execFile } from 'node:child_process';
import { mkdtempDisposable, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

function smoke(cache: string, ...args: string[]) {
  return promisify(execFile)('npm', ['run', 'test:smoke', '--', ...args], {
    env: { ...process.env, PLAYWRIGHT_BROWSERS_PATH: cache, PLAYWRIGHT_DOWNLOAD_HOST: 'http://127.0.0.1:9' },
  });
}

it('can list smoke tests without downloading a browser', async () => {
  await using cache = await mkdtempDisposable(join(tmpdir(), 'salt-browsers-'));
  await smoke(cache.path, '--list');
  expect(await readdir(cache.path)).toEqual([]);
}, 30_000);

it('prints the Chromium shell install command before building when the browser is missing', async () => {
  await using cache = await mkdtempDisposable(join(tmpdir(), 'salt-browsers-'));
  await using results = await mkdtempDisposable(join(tmpdir(), 'salt-smoke-results-'));
  await expect(smoke(cache.path, 'release.spec.ts', '--output', results.path)).rejects.toMatchObject({
    stderr: expect.stringContaining('npx playwright install --only-shell chromium'),
    stdout: expect.not.stringContaining('vite build'),
  });
  expect(await readdir(cache.path)).toEqual([]);
}, 30_000);
