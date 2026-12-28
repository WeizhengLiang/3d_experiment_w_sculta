// Preloaded into the soak runner by runner.test.mjs (node --import). It gives the
// runner's browser launch or page the fault named in SOAK_FAULT and leaves the runner
// itself unchanged.
import { chmod, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';

// The browser process starts 75 s late: after the runner's 60 s launch deadline and
// before Playwright's 3-minute default. The wrapper writes its PID, and the browser
// keeps that PID when the wrapper becomes it.
async function slowBrowser(options) {
  const server = await chromium.launchServer(options);
  const browser = server.process().spawnfile;
  await server.close();
  const dir = process.env.SOAK_FAULT_DIR;
  const wrapper = join(dir, 'slow-browser');
  await writeFile(wrapper, `#!/bin/sh\necho $$ > '${join(dir, 'browser.pid')}'\nsleep 75\nexec '${browser}' "$@"\n`);
  await chmod(wrapper, 0o755);
  return { ...options, executablePath: wrapper };
}

// Only the salt works uses this model; case 1 does not.
const hubModel = '**/assets/models/family-house.glb';
const faults = {
  // The salt works never finishes loading, but its markers still open case 1.
  'hub-stall': { page: page => page.route(hubModel, () => { /* Never answered. */ }) },
  // The salt works fails to load and shows its error.
  'hub-error': {
    page: page => page.route(hubModel, route =>
      route.fulfill({ contentType: 'model/gltf-binary', body: 'not a model' })),
  },
  // The page's main thread stops for good just before the runner's first page.evaluate,
  // in playCase() before the storm, so the run does not depend on how fast CI plays.
  'page-hang': {
    page: page => {
      const evaluate = page.evaluate;
      page.evaluate = function (...args) {
        page.evaluate = evaluate;
        evaluate.call(page, () => { for (;;) { /* A hung page. */ } }).catch(() => { /* Closed. */ });
        return evaluate.apply(page, args);
      };
    },
  },
  // The page closes one second into case 1's storm, which lasts far longer. By then the
  // runner has seen the storm and is waiting for the investigation.
  'storm-close': {
    page: page => {
      page.getByRole('navigation', { name: 'Investigation' }).waitFor({ timeout: 0 })
        .then(() => delay(1_000)).then(() => page.close()).catch(() => { /* The run ended first. */ });
    },
  },
  'slow-launch': { launch: slowBrowser },
};
const fault = faults[process.env.SOAK_FAULT];
if (!fault) throw new Error(`Unknown SOAK_FAULT "${process.env.SOAK_FAULT}"`);

const launch = chromium.launch;
chromium.launch = async function (options, ...rest) {
  const browser = await launch.call(this, fault.launch ? await fault.launch(options) : options, ...rest);
  if (!fault.page) return browser;
  const newPage = browser.newPage;
  browser.newPage = async function (...pageArgs) {
    const page = await newPage.apply(this, pageArgs);
    await fault.page(page);
    return page;
  };
  return browser;
};
