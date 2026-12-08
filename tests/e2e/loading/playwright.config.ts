import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

const fixture = 'tests/e2e/loading/vite.config.mjs';
const out = 'tests/e2e/loading/.vite/build';

export default defineConfig({
  testDir: '.', testMatch: '*.spec.ts', outputDir: './captures/runs', workers: 1,
  use: { launchOptions, reuseContext: restrictedMac },
  webServer: {
    cwd: process.cwd(),
    // Build the normal release first. Add the fixture as a separate document on the same cache origin.
    command: `npm run build -- --manifest --outDir ${out} && npm run build -- --config ${fixture} && npm run preview -- --config tools/budgets/preview.mjs --outDir ${out} --host 127.0.0.1 --port 0 --bypass-lock`,
    env: { VITE_TEST_HOOKS: '0' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
