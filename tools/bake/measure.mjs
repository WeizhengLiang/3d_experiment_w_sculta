import { chromium } from '@playwright/test';
import { createServer } from 'vite';
import { launchOptions } from '../../tests/e2e/smoke/chromium.ts';

// Run the game's renderer, clock and physics system. Supply the test block
// through the scene service, in place of a case GLB.
const server = await createServer({ server: { host: '127.0.0.1', port: 0, hmr: false, watch: null } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch(launchOptions);
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  const rapierRequests = [];
  page.on('request', request => {
    if (request.url().includes('rapier3d-deterministic-compat')) rapierRequests.push(request.url());
  });
  await page.route('**/src/scene/system.ts', route => route.fulfill({
    contentType: 'text/javascript',
    body: `export default { id: 'scene', order: 60, init(ctx) {
      const block = ctx.scene.children.find(o => o.geometry?.type === 'BoxGeometry');
      block.name = 'stack';
      block.scale.set(0.4, 1.2, 0.4);
      block.position.set(0.08, 1.2, 0);
      ctx.services.provide('diorama', { object: id => ctx.scene.getObjectByName(id) });
      window.collapseContext = ctx;
    } };`,
  }));
  await page.goto(new URL('?tier=webgl2', server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => window.collapseContext?.state.state === 'title');
  if (rapierRequests.length) throw new Error('Rapier was requested on title');
  const times = await page.evaluate(async () => {
    const { state, services, events } = window.collapseContext;
    state.goto('hub');
    state.goto('caseIntro');
    const collapse = services.get('collapse');
    await collapse.prepare('test');
    state.goto('storm');
    const intervals = [];
    let previous;
    let handle;
    function sample(now) {
      if (previous !== undefined) intervals.push(now - previous);
      previous = now;
      handle = requestAnimationFrame(sample);
    }
    events.on('break', () => { handle = requestAnimationFrame(sample); });
    await collapse.play();
    cancelAnimationFrame(handle);
    return intervals.sort((a, b) => a - b);
  });
  if (!rapierRequests.length) throw new Error('Rapier was never requested during preparation');
  if (!times.length) throw new Error('No rendered collapse frames measured');
  const percentile = p => times[Math.ceil(p * times.length) - 1].toFixed(2);
  console.info('Chromium %s, WebGL 2 / SwiftShader, 1920x1080, %d rendered intervals: median %s ms, p95 %s ms',
    browser.version(), times.length, percentile(0.5), percentile(0.95));
} finally {
  await browser?.close();
  await server.close();
}
