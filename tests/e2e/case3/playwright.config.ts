import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

const buildDir = 'tests/e2e/case3/.vite/preview';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './captures/runs',
  workers: 1,
  // A run includes a cold load, a complete investigation and three replays on software WebGL.
  timeout: 420_000,
  expect: { timeout: 15_000 },
  use: {
    launchOptions, reuseContext: restrictedMac, reducedMotion: 'reduce',
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    cwd: process.cwd(),
    command: `npm run build -- --outDir ${buildDir} && npm run preview -- --outDir ${buildDir} --host 127.0.0.1 --port 0`,
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
