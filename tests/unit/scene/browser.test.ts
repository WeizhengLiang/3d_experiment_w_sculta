import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { it } from 'vitest';

// The project check discovers this directory. Use the scene runner's real fixture and browser config.
it('passes the scene Playwright suite', async () => {
  const cli = fileURLToPath(import.meta.resolve('@playwright/test/cli'));
  const run = promisify(execFile)(process.execPath, [
    cli, 'test', '-c', 'tests/e2e/scene/playwright.config.ts', '--workers=1', '--reporter=list', '--global-timeout=180000',
  ]);
  run.child.stdout?.pipe(process.stdout);
  await run;
}, 200_000);
