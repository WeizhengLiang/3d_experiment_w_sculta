import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';

const bar = readFileSync(new URL('../../../docs/bar.md', import.meta.url), 'utf8');
const budget = bar.match(/First visit to the title \| ≤ ([\d.]+) MB transferred, ≤ ([\d.]+) s on a ([\d.]+) Mbps line/);
if (!budget) throw new Error('Missing first-visit title budget in docs/bar.md');
const [megabytes, seconds, megabitsPerSecond] = budget.slice(1).map(Number);

for (const [width, height] of [[1280, 720], [1920, 1080]]) {
  test(`intact pump-house title at ${width}×${height} on WebGL 2`, async ({ page }, info) => {
    await page.setViewportSize({ width, height });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 0,
      downloadThroughput: megabitsPerSecond * 1e6 / 8, uploadThroughput: megabitsPerSecond * 1e6 / 8,
    });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    // Element Timing records when the browser paints the still and the lettering.
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const canvas = document.getElementById('scene');
        canvas?.setAttribute('elementtiming', 'title-still');
        const heading = document.querySelector('.salt-title h1');
        if (heading) {
          heading.setAttribute('elementtiming', 'title-heading');
          observer.disconnect();
        }
      });
      observer.observe(document, { childList: true, subtree: true });
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if ('identifier' in entry && (entry.identifier === 'title-heading' || entry.identifier === 'title-still')) {
            performance.mark(entry.identifier, { startTime: entry.startTime });
          }
        }
      }).observe({ type: 'element', buffered: true });
      const loaded = new MutationObserver(() => {
        if (!document.querySelector('canvas[aria-label="Pump-house diorama at dusk"]')) return;
        loaded.disconnect();
        requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('diorama-frame')));
      });
      loaded.observe(document, { subtree: true, attributes: true, attributeFilter: ['aria-label'] });
    });
    await page.goto('/?tier=webgl2');
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeVisible();
    await expect(page.locator('#state')).toHaveCount(0);
    expect(await page.evaluate(() => '__salt' in window)).toBe(false);
    await expect(page.locator('#build')).toBeVisible();
    await expect(page.locator('#build')).toHaveText(/^build .+/);
    const scene = page.getByRole('img', { name: 'Pump-house diorama at dusk' });
    await expect(scene).toBeVisible();
    expect(await scene.evaluate(el =>
      el instanceof HTMLCanvasElement && el.getContext('webgl2') instanceof WebGL2RenderingContext,
    )).toBe(true);
    await expect(page.getByRole('alert')).toHaveCount(0);
    expect(errors).toEqual([]);
    await page.waitForFunction(() => ['title-heading', 'title-still', 'diorama-frame']
      .every(name => performance.getEntriesByName(name).length > 0));
    const visit = await page.evaluate(async () => {
      // Include any font request started before first paint in the completed transfer entries.
      await document.fonts.ready;
      const [heading] = performance.getEntriesByName('title-heading');
      const [still] = performance.getEntriesByName('title-still');
      const [diorama] = performance.getEntriesByName('diorama-frame');
      if (!heading || !still || !diorama) throw new Error('Missing title paint or diorama frame');
      const firstFrame = Math.max(still.startTime, heading.startTime);
      const resources = performance.getEntries().filter(
        (entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming);
      // Charge the whole transfer for every request started before this paint.
      const bytesBy = (time: number) => resources.filter(r => r.startTime <= time)
        .reduce((sum, r) => sum + r.transferSize, 0);
      return {
        bytes: bytesBy(firstFrame), ms: Math.ceil(firstFrame),
        sceneBytes: bytesBy(diorama.startTime), sceneMs: Math.ceil(diorama.startTime),
        intact: resources.some(r => r.name.endsWith('/models/pump-house.glb')),
        fractures: resources.some(r => r.name.includes('/pieces/') || r.name.includes('/tracks/')),
      };
    });
    console.info(`${width}×${height} cold at ${megabitsPerSecond} Mbps: ${JSON.stringify(visit)}`);
    await info.attach('cold visit', { body: JSON.stringify(visit), contentType: 'application/json' });
    expect(visit.intact).toBe(true);
    expect(visit.fractures).toBe(false);
    expect(visit.bytes).toBeLessThanOrEqual(megabytes * 1e6);
    expect(visit.ms).toBeLessThanOrEqual(seconds * 1000);

    // Compare the live WebGL frame without the loading still behind it.
    await scene.evaluate(el => el.style.removeProperty('background'));
    await expect(page).toHaveScreenshot(`title-${width}x${height}.png`, {
      // System-font menu labels and the changing build ID use fixed font sizes at both viewports.
      maxDiffPixels: 2_000,
    });
  });
}

test('the test build labels the title and the menu works while its models are pending', async ({ page }) => {
  const settings = page.getByRole('heading', { name: 'Settings', exact: true });
  await page.route('**/title-*.json', async route => {
    await settings.waitFor();
    await route.continue();
  });
  const manifest = page.waitForRequest('**/title-*.json');
  await page.goto(new URL('/?tier=webgl2', process.env.SALT_TITLE_TEST_URL).href);
  await manifest;
  await expect(page.locator('#state')).toHaveText('title');
  await expect(page.locator('#state')).toBeVisible();
  const buildId = await page.evaluate(() => window.__salt!.buildId);
  await expect(page.locator('#build')).toHaveText('build ' + buildId);
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await expect(settings).toBeVisible();
  await page.waitForFunction(() => window.__salt?.ready());
  await page.getByRole('button', { name: 'Back', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Pump-house diorama at dusk' })).toBeVisible();
});
