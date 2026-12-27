import { expect, test, type Page } from '@playwright/test';
import { beginStorm } from '../hub/begin';
import { caseFiles, track } from './case-files';
import { freshSave } from '../../../src/core/save';

// These visits can compile the release shaders and prepare Rapier on a software renderer.
test.describe.configure({ timeout: 150_000 });

async function waitForHubPreload(page: Page, paths: string[]) {
  // Intact models and their loader can already be cached from the title.
  await expect.poll(() => page.evaluate(paths => paths.filter(path =>
    !performance.getEntriesByName(new URL(path, location.origin).href).length), paths),
  { message: 'The hub must warm every case file before it opens', timeout: 30_000 }).toEqual([]);
}

async function expectCachedCase(page: Page, paths: string[]) {
  const opened = await page.evaluate(() => performance.now());
  await page.getByRole('button', { name: /^The pump house.*Open/i }).click();
  await beginStorm(page);
  const pause = page.getByRole('button', { name: 'Pause', exact: true });
  const outcome = pause.or(page.getByRole('alert')).first();
  await outcome.waitFor({ state: 'visible', timeout: 90_000 });
  expect(await outcome.innerText(), 'Opening the cached case').toBe('Pause');
  await expect(page.locator('progress')).toHaveJSProperty('value', 100, { timeout: 30_000 });
  const loads = await page.evaluate(({ paths, opened }) => paths.map(path => {
    const entries = performance.getEntriesByName(new URL(path, location.origin).href)
      .filter((entry): entry is PerformanceResourceTiming => entry instanceof PerformanceResourceTiming
        && entry.startTime >= opened);
    return {
      path,
      loadedByGame: entries.some(entry => entry.initiatorType === 'fetch' && entry.encodedBodySize > 0),
      transferred: entries.reduce((bytes, entry) => bytes + entry.transferSize, 0),
    };
  }), { paths, opened });
  // The pieces GLB is shared in memory between the hub preload and the scene (#62),
  // so the page downloads it once, before the case opens, and never again.
  const shared = (path: string) => path.includes('/assets/pieces/');
  expect(loads).toEqual(paths.map(path => ({ path, loadedByGame: !shared(path), transferred: 0 })));
  const pieceFetches = await page.evaluate(paths => paths.map(path =>
    performance.getEntriesByName(new URL(path, location.origin).href).length), paths.filter(shared));
  expect(pieceFetches).toEqual(paths.filter(shared).map(() => 1));
}

test('the release title reports downloaded bytes and waits for its live frame', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/models/pump-house.glb', async route => { await gate; await route.continue(); });
  const physics: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.includes('/assets/rapier')) physics.push(request.url());
  });
  try {
    await page.goto('/?tier=webgl2', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('#state')).toHaveCount(0);
    await expect(page.getByText('Preparing the title…')).toBeVisible();
    await expect(page.locator('.salt-loading span')).toHaveText(/[1-9][\d,]* bytes/);
    await expect(page.getByRole('progressbar')).not.toHaveJSProperty('value', 100);
    release();
    await expect(page.locator('progress')).toHaveJSProperty('value', 100, { timeout: 30_000 });
    await expect(page.getByRole('img', { name: 'Pump-house diorama at dusk' })).toBeVisible();
    expect(physics, 'The title must not fetch the physics engine').toEqual([]);
  } finally {
    release();
  }
});

test('release hub warms case files before the player opens the case', async ({ page }) => {
  const { data, scripts } = caseFiles('release');
  const save = { ...freshSave(), currentState: 'hub' };
  await page.addInitScript(save => localStorage.setItem('salt.save', JSON.stringify(save)), save);
  await page.goto('/?tier=webgl2');
  await expect(page.locator('progress')).toHaveJSProperty('value', 100, { timeout: 30_000 });
  expect(await page.evaluate(track => performance.getEntriesByName(new URL(track, location.origin).href).length, track)).toBe(0);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'The salt works' })).toBeVisible();
  await waitForHubPreload(page, [...data, ...scripts]);
  await expectCachedCase(page, data);
});

test('release scene and collapse loaders reuse files warmed by the loading component', async ({ page }) => {
  const { data, scripts } = caseFiles('fixture');
  await page.goto('/tests/e2e/loading/fixture.html');
  await page.getByText('Enter hub').click();
  await waitForHubPreload(page, [...data, ...scripts]);
  await page.goto('/?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expectCachedCase(page, data);
});
