import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from './tests/e2e/smoke/chromium';

export default defineConfig({
  testDir: './tests/e2e/smoke',
  testMatch: '**/*.spec.ts',
  // CI renders with software WebGL, which compiles shaders far slower than a real GPU.
  // Boot-time budgets are measured by the performance work, not by these waits.
  timeout: 90_000,
  expect: { timeout: 30_000 },
  use: {
    browserName: 'chromium',
    // Single-process Chromium exits when its last context closes.
    reuseContext: restrictedMac,
    viewport: { width: 1280, height: 720 },
    launchOptions,
  },
  webServer: [
    {
      command: 'node tests/e2e/smoke/chromium.ts && npm run test:release && npm run preview -- --outDir dist --host 127.0.0.1 --port 0',
      env: { VITE_TEST_HOOKS: '0' },
      stdout: 'pipe',
      wait: { stdout: /Local:\s+(?<salt_release_url>http:\/\/127\.0\.0\.1:\d+)\// },
    },
    {
      command: 'npm run build -- --outDir dist-smoke && npm run preview -- --outDir dist-smoke --host 127.0.0.1 --port 0 --bypass-lock',
      env: { VITE_TEST_HOOKS: '1' },
      wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
    },
  ],
});
