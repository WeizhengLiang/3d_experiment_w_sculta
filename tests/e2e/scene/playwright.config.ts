import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

export default defineConfig({
  testDir: '.',
  outputDir: './captures/results',
  testMatch: '*.spec.ts',
  use: { launchOptions, reuseContext: restrictedMac, viewport: { width: 960, height: 540 } },
  webServer: {
    cwd: '.',
    command: 'npm run dev -- --host 127.0.0.1 --port 0 --bypass-lock',
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
