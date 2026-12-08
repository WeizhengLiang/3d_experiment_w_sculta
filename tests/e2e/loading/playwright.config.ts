import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

const config = 'tests/e2e/loading/vite.config.mjs';

export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', outputDir: './captures/runs', workers: 1,
  use: { launchOptions, reuseContext: restrictedMac },
  webServer: {
    cwd: process.cwd(),
    command: `npm run build -- --config ${config} && npm run preview -- --config ${config} --host 127.0.0.1 --port 0 --bypass-lock`,
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
