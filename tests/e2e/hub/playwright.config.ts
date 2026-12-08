import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './captures',
  workers: 1,
  timeout: 180_000,
  use: {
    launchOptions, reuseContext: restrictedMac, reducedMotion: 'reduce',
    viewport: { width: 1280, height: 720 },
  },
  webServer: {
    cwd: process.cwd(),
    command: 'npm run dev -- --host 127.0.0.1 --port 0',
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
