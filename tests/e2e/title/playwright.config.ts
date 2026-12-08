import { defineConfig } from '@playwright/test';
import { launchOptions, restrictedMac } from '../smoke/chromium';

function preview(build: string) {
  const outDir = `tests/e2e/title/.vite/${build}`;
  return `npm run build -- --outDir ${outDir} && npm run preview -- --outDir ${outDir} --host 127.0.0.1 --port 0 --bypass-lock`;
}

export default defineConfig({
  testDir: '.',
  testMatch: '*.spec.ts',
  outputDir: './captures',
  snapshotPathTemplate: '{testDir}/proof/{arg}{ext}',
  workers: 1,
  // Software WebGL can take several seconds to composite each full-resolution capture.
  timeout: 90_000,
  expect: { timeout: 30_000 },
  use: { launchOptions, reuseContext: restrictedMac, deviceScaleFactor: 1, screenshot: 'on' },
  webServer: [
    {
      cwd: process.cwd(), command: preview('release'), env: { VITE_TEST_HOOKS: '0' },
      wait: { stdout: /Local:\s+(?<playwright_test_base_url>http:\/\/127\.0\.0\.1:\d+)\// },
    },
    {
      cwd: process.cwd(), command: preview('test'), env: { VITE_TEST_HOOKS: '1' },
      wait: { stdout: /Local:\s+(?<salt_title_test_url>http:\/\/127\.0\.0\.1:\d+)\// },
    },
  ],
});
