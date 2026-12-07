import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

const buildDir = 'tests/e2e/audio/.vite/preview';

export default defineConfig({
  testDir: '.',
  outputDir: './test-results',
  testMatch: '*.spec.ts',
  workers: 1,
  use: {
    browserName: 'chromium', reuseContext: restrictedMac,
    launchOptions: { args: [...launchOptions.args, '--autoplay-policy=document-user-activation-required'] },
  },
  webServer: {
    command: `npm run build -- --config tests/e2e/audio/vite.config.mjs --outDir ${buildDir} && npm run preview -- --outDir ${buildDir} --host 127.0.0.1 --port 0`,
    cwd: process.cwd(),
    env: { VITE_TEST_HOOKS: '1' },
    wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
  },
});
