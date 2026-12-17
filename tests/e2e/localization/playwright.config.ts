import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

const buildDir = 'tests/e2e/localization/.vite/preview';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './captures/runs',
  workers: 1,
  // Each run includes a cold load and a complete investigation on software WebGL.
  timeout: 300_000,
  expect: { timeout: 15_000 },
  use: {
    locale: 'fr-FR', actionTimeout: 15_000, launchOptions, reuseContext: restrictedMac, reducedMotion: 'reduce',
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    cwd: process.cwd(),
    command: `npm run build -- --outDir ${buildDir} && npm run preview -- --outDir ${buildDir} --host 127.0.0.1 --port 0 --bypass-lock`,
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
