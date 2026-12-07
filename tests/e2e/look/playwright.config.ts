import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

export default defineConfig({
  testDir: '.',
  outputDir: './captures',
  workers: 1,
  timeout: 90_000,
  use: {
    browserName: 'chromium',
    viewport: { width: 960, height: 600 },
    reuseContext: restrictedMac,
    launchOptions: {
      args: restrictedMac
        ? [...launchOptions.args, '--enable-unsafe-webgpu', '--use-webgpu-adapter=swiftshader']
        : launchOptions.args,
    },
  },
  webServer: {
    command: 'npm run dev -- --host 127.0.0.1 --port 0',
    cwd: process.cwd(),
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
