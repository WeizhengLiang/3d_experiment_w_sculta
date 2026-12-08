import { defineConfig } from '@playwright/test';
import { launchOptions } from '../smoke/chromium';

export default defineConfig({
  testDir: '.',
  testMatch: 'case1.spec.ts',
  outputDir: './captures',
  timeout: 90_000,
  use: { launchOptions, viewport: { width: 1100, height: 720 } },
  webServer: {
    cwd: process.cwd(),
    command: 'npm run dev -- --host 127.0.0.1 --port 0',
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
