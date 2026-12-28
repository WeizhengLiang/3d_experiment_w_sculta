import { freshSave } from '../../../src/core/save';
import { expect, test } from '@playwright/test';
import { byteSize, caseFiles, track } from './case-files';
import firstCase from '../../../content/cases/case1.json' with { type: 'json' };

test('hub loads every external case asset once and progress waits for the storm draw', async ({ page }) => {
  const { data, scripts } = caseFiles('fixture');
  const totalBytes = [...data, ...scripts].reduce((sum, path) => sum + byteSize(path), 0);
  const seen: string[] = [];
  page.on('request', req => seen.push(new URL(req.url()).pathname));
  let releaseTrack!: () => void;
  const gate = new Promise<void>(resolve => { releaseTrack = resolve; });
  await page.route('**' + track, async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/tests/e2e/loading/fixture.html');
  await expect(page.getByText('Preparing the title…')).toBeVisible();
  await expect(page.getByRole('progressbar')).not.toHaveJSProperty('value', 100);
  await page.getByText('Draw frame').click();
  await expect(page.locator('progress')).toHaveJSProperty('value', 100);
  // A long-lived tab may have filled its Resource Timing history before entering the hub.
  await page.evaluate(() => performance.setResourceTimingBufferSize(0));
  await page.getByText('Enter hub').click();
  await expect.poll(() => data.filter(path => !seen.includes(path))).toEqual([]);
  const bar = page.getByRole('progressbar');
  await expect(bar).toHaveCount(0);
  await page.getByText('Open case').click();
  await expect(bar).toBeVisible();
  await expect(page.getByText((totalBytes - byteSize(track)).toLocaleString() + ' bytes', { exact: true })).toBeVisible();
  await expect(bar).not.toHaveJSProperty('value', 100);
  releaseTrack();
  await expect(page.getByText('Preparing the scene…')).toBeVisible();
  await expect(page.getByText(totalBytes.toLocaleString() + ' bytes · 99%')).toBeVisible();
  await page.getByText('Draw frame').click();
  await expect(bar).not.toHaveJSProperty('value', 100);
  await page.getByText('Enter storm').click();
  await expect(bar).not.toHaveJSProperty('value', 100);
  await page.getByText('Draw frame').click();
  await expect(page.locator('progress')).toHaveJSProperty('value', 100);
  for (const file of data) expect(seen.filter(path => path === file), file).toHaveLength(1);
});

test('a failed hub preload can be retried when the player opens the case', async ({ page }) => {
  let attempts = 0;
  await page.route('**/assets/tracks/case1.json', async route => {
    if (++attempts === 1) await route.fulfill({ status: 503, body: 'Unavailable' });
    else await route.continue();
  });
  await page.goto('/tests/e2e/loading/fixture.html');
  await expect(page.getByText('Preparing the title…')).toBeVisible();
  const failed = page.waitForResponse(response => response.status() === 503);
  await page.getByText('Enter hub').click();
  await failed;
  await page.getByText('Open case').click();
  await expect(page.getByText('Preparing the scene…')).toBeVisible();
  expect(attempts).toBe(2);
  await expect(page.getByRole('progressbar')).toHaveJSProperty('value', 99);
});

// Rapier's chunk fetches its WebAssembly only after the chunk itself arrives.
for (const rapier of ['**/assets/rapier-*.js', '**/assets/rapier*.wasm']) {
  test(`an outstanding Rapier download (${rapier}) holds progress even after a storm draw`, async ({ page }) => {
    let release!: () => void;
    const gate = new Promise<void>(resolve => { release = resolve; });
    await page.route(rapier, async route => { await gate; await route.continue(); });
    try {
      await page.goto('/tests/e2e/loading/fixture.html');
      const request = page.waitForRequest(rapier, { timeout: 5000 });
      await page.getByText('Enter hub').click();
      await request;
      await page.getByText('Open case').click();
      await page.getByText('Enter storm').click();
      await page.getByText('Draw frame').click();
      await expect(page.getByText('Loading case…')).toBeVisible();
      await expect(page.getByRole('progressbar')).not.toHaveAttribute('value', /^(99|100)$/);
      release();
      await expect(page.getByText('Preparing the scene…')).toBeVisible();
      await page.getByText('Draw frame').click();
      await expect(page.locator('progress')).toHaveJSProperty('value', 100);
    } finally {
      release();
    }
  });
}

test('a loaded case hides progress after its first frames until its storm, and a late download does not bring it back', async ({ page }) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**' + track, async route => { await gate; await route.continue(); });
  const drawnStorms = () => page.evaluate(() => performance.getEntriesByName('drawn-storm', 'mark').length);
  try {
    await page.goto('/tests/e2e/loading/fixture.html');
    await page.getByText('Enter hub').click();
    await page.getByText('Open case').click();
    const progress = page.locator('.salt-loading');
    await expect(progress).toBeVisible();
    await page.getByText('Finish load').click();
    // The renderer can take long over the first frames, so the screen stays until they are drawn
    // and the browser asks for one more.
    const coveredAfterDraw = () => page.evaluate(() => {
      document.querySelector<HTMLElement>('#frame')!.click();
      return !document.querySelector<HTMLElement>('.salt-loading')!.hidden;
    });
    expect(await coveredAfterDraw()).toBe(true);
    await page.evaluate(async () => { for (let n = 0; n < 3; n++) await new Promise(requestAnimationFrame); });
    await expect(progress).toBeVisible();
    await expect(progress).toContainText('Preparing the scene…');
    expect(await coveredAfterDraw()).toBe(true);
    await expect(progress).toBeHidden();
    // The screen covers the first storm frame, and only that: the case itself has loaded.
    await page.getByText('Enter storm').click();
    await expect(progress).toBeVisible();
    await expect(progress).toContainText('Preparing the scene…');
    await page.getByText('Draw frame').click();
    await expect(progress).toBeHidden();
    // The budget check's milestone still waits for every download.
    expect(await drawnStorms()).toBe(0);
    const late = page.waitForEvent('requestfinished', request => request.url().endsWith(track));
    release();
    await late;
    await expect(async () => {
      await page.getByText('Draw frame').click();
      expect(await drawnStorms()).toBe(1);
    }).toPass({ timeout: 15_000 });
    await expect(progress).toBeHidden();
    // The next case reports its own progress again.
    await page.reload();
    await page.getByText('Enter hub').click();
    await page.getByText('Open case').click();
    await expect(progress).toBeVisible();
  } finally {
    release();
  }
});

test('a solved case only loads when chosen for replay', async ({ page }) => {
  const save = { ...freshSave(), casesSolved: [firstCase.id] };
  await page.addInitScript(save => localStorage.setItem('salt.save', JSON.stringify(save)), save);
  const tracks: string[] = [];
  page.on('request', req => {
    if (req.url().endsWith(firstCase.storm.trackUrl.slice(1))) tracks.push(req.url());
  });
  await page.goto('/tests/e2e/loading/fixture.html');
  await page.getByText('Enter hub').click();
  await page.waitForLoadState('networkidle');
  expect(tracks).toHaveLength(0);
  await page.getByText('Open case').click();
  await expect(page.getByText('Preparing the scene…')).toBeVisible();
  expect(tracks).toHaveLength(1);
});
