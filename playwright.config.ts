import { defineConfig } from '@playwright/test';

// Restricted macOS runners cannot register Chromium's interprocess Mach service.
const restrictedMac = process.platform === 'darwin' && process.env.CODEX_SANDBOX === 'seatbelt';
const processArgs = restrictedMac ? ['--single-process', '--in-process-gpu'] : [];

export default defineConfig({
  testDir: './tests/e2e/smoke',
  testMatch: '**/*.spec.ts',
  use: {
    browserName: 'chromium',
    // Single-process Chromium exits when its last context closes.
    reuseContext: restrictedMac,
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', ...processArgs] },
  },
  webServer: [
    {
      command: 'npm run build && npm run preview -- --outDir dist --host 127.0.0.1 --port 0',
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
