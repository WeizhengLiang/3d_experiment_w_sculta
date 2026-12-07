import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
import { launchOptions } from '../smoke/chromium';

export default defineConfig({
  testDir: '.',
  testMatch: 'peak.spec.ts',
  workers: 1,
  // 50,000 particles over 39 frames in software WebGL on CI takes far longer than 30 s.
  // The test checks counts and phases, not speed; frame-time budgets belong to #26.
  timeout: 180_000,
  expect: { timeout: 30_000 },
  use: { viewport: { width: 1920, height: 1080 }, launchOptions },
  webServer: {
    command: 'npm run build -- --outDir dist-smoke && npm run preview -- --outDir dist-smoke --host 127.0.0.1 --port 0',
    cwd: fileURLToPath(new URL('../../../', import.meta.url)),
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
