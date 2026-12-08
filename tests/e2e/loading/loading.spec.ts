import { statSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import manifest from '../../../content/dioramas/pump-house.json' with { type: 'json' };
import firstCase from '../../../content/cases/case1.json' with { type: 'json' };

test('hub loads every external case asset once and progress waits for the storm draw', async ({ page }) => {
  const urls = new Set(manifest.models.flatMap(model =>
    [model.url, model.breakable?.piecesUrl].filter((url): url is string => !!url && !url.startsWith('data:'))));
  const sceneBytes = [...urls].reduce((sum, url) => sum + statSync('public/' + url).size,
    statSync('content/dioramas/pump-house.json').size);
  const totalBytes = sceneBytes + statSync('public/' + firstCase.storm.trackUrl).size;
  urls.add(firstCase.storm.trackUrl);
  const seen: string[] = [];
  page.on('request', req => seen.push(new URL(req.url()).pathname));
  const track = '**/assets/tracks/case1.json';
  let releaseTrack!: () => void;
  const gate = new Promise<void>(resolve => { releaseTrack = resolve; });
  await page.route(track, async route => {
    await gate;
    await route.continue();
  });
  await page.goto('/tests/e2e/loading/fixture.html');
  await expect(page.getByText('Loading title…')).toBeVisible();
  await expect(page.getByRole('progressbar')).not.toHaveJSProperty('value', 100);
  await page.getByText('Draw frame').click();
  await expect(page.locator('progress')).toHaveJSProperty('value', 100);
  await page.getByText('Enter hub').click();
  await expect.poll(() => [...urls].filter(url => !seen.includes(url.slice(1)))).toEqual([]);
  const bar = page.getByRole('progressbar');
  await expect(bar).toHaveCount(0);
  await page.getByText('Open case').click();
  await expect(bar).toBeVisible();
  await expect(page.getByText(sceneBytes.toLocaleString() + ' bytes', { exact: true })).toBeVisible();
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
  for (const url of urls) expect(seen.filter(path => path === url.slice(1)), url).toHaveLength(1);
});

test('a failed hub preload can be retried when the player opens the case', async ({ page }) => {
  let attempts = 0;
  await page.route('**/assets/tracks/case1.json', async route => {
    if (++attempts === 1) await route.fulfill({ status: 503, body: 'Unavailable' });
    else await route.continue();
  });
  await page.goto('/tests/e2e/loading/fixture.html');
  await expect(page.getByText('Loading title…')).toBeVisible();
  const failed = page.waitForResponse(response => response.status() === 503);
  await page.getByText('Enter hub').click();
  await failed;
  await page.getByText('Open case').click();
  await expect(page.getByText('Preparing the scene…')).toBeVisible();
  expect(attempts).toBe(2);
  await expect(page.getByRole('progressbar')).toHaveJSProperty('value', 99);
});
