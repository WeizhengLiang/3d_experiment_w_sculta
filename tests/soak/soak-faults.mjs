// Preloaded into the soak runner by runner.test.mjs (node --import). It gives the
// runner's page the fault named in SOAK_FAULT and leaves the runner itself unchanged.
import { chromium } from '@playwright/test';

// Only the salt works uses this model; case 1 does not.
const hubModel = '**/assets/models/family-house.glb';
const faults = {
  // The salt works never finishes loading, but its markers still open case 1.
  'hub-stall': page => page.route(hubModel, () => { /* Never answered. */ }),
  // The salt works fails to load and shows its error.
  'hub-error': page => page.route(hubModel, route =>
    route.fulfill({ contentType: 'model/gltf-binary', body: 'not a model' })),
  // The page's main thread stops for good just before the runner's first page.evaluate,
  // in playCase() before the storm, so the run does not depend on how fast CI plays.
  'page-hang': page => {
    const evaluate = page.evaluate;
    page.evaluate = function (...args) {
      page.evaluate = evaluate;
      evaluate.call(page, () => { for (;;) { /* A hung page. */ } }).catch(() => { /* Closed. */ });
      return evaluate.apply(page, args);
    };
  },
};
const fault = faults[process.env.SOAK_FAULT];
if (!fault) throw new Error(`Unknown SOAK_FAULT "${process.env.SOAK_FAULT}"`);

const launch = chromium.launch;
chromium.launch = async function (...args) {
  const browser = await launch.apply(this, args);
  const newPage = browser.newPage;
  browser.newPage = async function (...pageArgs) {
    const page = await newPage.apply(this, pageArgs);
    await fault(page);
    return page;
  };
  return browser;
};
