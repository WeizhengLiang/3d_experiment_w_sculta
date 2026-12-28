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
  await beginStorm(page, { storm: page.getByRole('button', { name: 'Pause', exact: true }) });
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

type Covered = Window & { coverChanges: boolean[] };

test('a hub preload that fails after the case opens leaves the loading screen up until the picture', async ({ page }) => {
  let failPreload!: () => void, release!: () => void;
  const preload = new Promise<void>(resolve => { failPreload = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  // The hub preloads the track with XMLHttpRequest, and the case itself loads it with fetch.
  await page.route('**' + track, async route => {
    if (route.request().resourceType() === 'xhr') {
      await preload;
      await route.fulfill({ status: 503, body: 'Unavailable' });
    } else {
      await gate;
      await route.continue();
    }
  });
  const trackRequest = (type: string) => page.waitForRequest(request =>
    request.resourceType() === type && request.url().endsWith(track), { timeout: 90_000 });
  const screen = page.locator('.salt-loading');
  const begin = page.locator('[data-action=begin]');
  try {
    await page.goto('/?tier=webgl2');
    await Promise.all([trackRequest('xhr'), page.getByRole('button', { name: 'Start', exact: true }).click()]);
    await Promise.all([trackRequest('fetch'), page.getByRole('button', { name: /^The pump house.*Open/i }).click()]);
    await expect(screen).toBeVisible();
    // Record each time the screen closes (true) or comes back (false).
    await page.evaluate(() => {
      const screen = document.querySelector<HTMLElement>('.salt-loading')!;
      const changes: boolean[] = (window as unknown as Covered).coverChanges = [];
      new MutationObserver(() => changes.push(screen.hasAttribute('hidden')))
        .observe(screen, { attributes: true, attributeFilter: ['hidden'] });
    });
    const failed = page.waitForResponse(response => response.status() === 503);
    failPreload();
    await (await failed).finished();
    // Time for the page to handle the failure while the case still waits for its own request.
    await page.waitForTimeout(500);
    await expect(screen).toBeVisible();
    await expect(begin).toHaveCount(0);
    release();
    await expect(begin).toBeVisible({ timeout: 90_000 });
    expect(await page.evaluate(() => (window as unknown as Covered).coverChanges)).toEqual([true]);
  } finally {
    failPreload();
    release();
  }
});

interface StormOpening { draws: number; coveredFrames: number; caption: string; drawsWhenOpen?: number }
type Watched = Window & { stormOpening: StormOpening };

/** Records what the page shows and draws after the press of the control that starts the storm. */
function watchOpening(control: string) {
  const opening: StormOpening = { draws: 0, coveredFrames: 0, caption: '' };
  (window as unknown as Watched).stormOpening = opening;
  const gl = WebGL2RenderingContext.prototype;
  for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'] as const) {
    const draw = gl[name] as (...args: unknown[]) => void;
    Object.assign(gl, { [name](...args: unknown[]) {
      opening.draws++;
      draw.apply(this, args);
    } });
  }
  const covered = () => !document.querySelector<HTMLElement>('.salt-loading')!.hidden;
  // Runs before the game's own handler.
  window.addEventListener('click', ({ target }) => {
    if (!(target instanceof Element && target.closest(control))) return;
    opening.draws = 0;
    new MutationObserver((_, observer) => {
      if (covered() && !document.querySelector('[data-action=pause]')) return;
      opening.drawsWhenOpen = opening.draws;
      observer.disconnect();
    }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
    // The game asked for its next frame first, so this sees whether that frame drew the scene.
    requestAnimationFrame(function look() {
      if (opening.draws) return;
      if (covered()) {
        opening.coveredFrames++;
        opening.caption = document.querySelector('.salt-loading')!.firstElementChild!.textContent;
        // Escape is Pause on the keyboard.
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      }
      requestAnimationFrame(look);
    });
  }, true);
}

/** The loading screen was painted before the first storm frame and stayed until it was drawn. Then Pause works. */
async function expectCoveredOpening(page: Page) {
  await expect(page.locator('.salt-loading')).toBeHidden();
  const opening = await page.evaluate(() => (window as unknown as Watched).stormOpening);
  expect(opening.drawsWhenOpen, 'Draw calls before the storm opened to the player').toBeGreaterThan(0);
  // The first storm frame blocks the page, so the screen must be painted in a frame before it.
  expect(opening.coveredFrames, 'Frames that showed the loading screen before the first draw').toBeGreaterThan(0);
  expect(opening.caption).toBe('Preparing the scene…');
  await expect(page.getByRole('navigation', { name: 'Investigation' })).toBeFocused();
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
}

test('the loading screen covers the first storm frame, and Pause works once it is gone', async ({ page }) => {
  await page.addInitScript(watchOpening, '[data-action=begin]');
  await page.goto('/?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: /^The pump house.*Open/i }).click();
  await beginStorm(page, { storm: page.getByRole('button', { name: 'Pause', exact: true }) });
  await expectCoveredOpening(page);
});

interface FrameGate { hold(): void; step(): Promise<void>; release(): void }
type Gated = Window & { frameGate: FrameGate };

/** Lets the test hold the animation frames back, as a busy machine does, and run them one at a time. */
function frameGate() {
  const request = window.requestAnimationFrame.bind(window);
  let held: FrameRequestCallback[] | undefined;
  window.requestAnimationFrame = callback => held ? -held.push(callback) : request(callback);
  (window as unknown as Gated).frameGate = {
    hold() { held = []; },
    step: () => new Promise(resolve => {
      const due = held!;
      held = [];
      request(time => {
        for (const callback of due) callback(time);
        resolve();
      });
    }),
    release() {
      const due = held!;
      held = undefined;
      due.forEach(callback => request(callback));
    },
  };
}

test('closing Settings before a continued storm draws keeps the loading screen until it has', async ({ page }) => {
  const save = { ...freshSave(), currentState: 'investigate' };
  await page.addInitScript(save => localStorage.setItem('salt.save', JSON.stringify(save)), save);
  await page.addInitScript(frameGate);
  await page.addInitScript(watchOpening, '.salt-back button');
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**' + track, async route => { await gate; await route.continue(); });
  try {
    await page.goto('/?tier=webgl2');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.locator('[data-action=settings]').click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
    await page.evaluate(() => (window as unknown as Gated).frameGate.hold());
    release();
    // Settings holds the new storm in pause. The game saves each state that it enters.
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('salt.save')!).currentState),
      { timeout: 90_000 }).toBe('pause');
    // The game skips this frame, so the storm is still undrawn when Settings closes.
    await page.evaluate(() => (window as unknown as Gated).frameGate.step());
    await page.getByRole('button', { name: 'Back', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Settings' })).toHaveCount(0);
    await expect(page.locator('.salt-loading')).toBeVisible();
    await expect(page.locator('[data-action=pause]')).toHaveCount(0);
    await page.evaluate(() => (window as unknown as Gated).frameGate.release());
    await expectCoveredOpening(page);
  } finally {
    release();
  }
});
