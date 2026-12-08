import { expect, test, type Page } from '@playwright/test';
import { caseFiles } from './case-files';
import { freshSave } from '../../../src/core/save';

async function waitForHubPreload(page: Page, paths: string[], entered: number) {
  await expect.poll(() => page.evaluate(({ paths, entered }) => paths.filter(path =>
    !performance.getEntriesByName(new URL(path, location.origin).href)
      .some(entry => entry.startTime >= entered)), { paths, entered }),
  { message: 'The hub must warm every case file before it opens' }).toEqual([]);
}

async function expectCachedCase(page: Page, paths: string[], button: string) {
  const opened = await page.evaluate(() => performance.now());
  await page.getByRole('button', { name: button, exact: true }).click();
  await expect(page.locator('#state')).toHaveText('storm', { timeout: 30_000 });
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
  expect(loads).toEqual(paths.map(path => ({ path, loadedByGame: true, transferred: 0 })));
}

test('release hub warms case files before the player opens the case', async ({ page }) => {
  const { data, scripts } = caseFiles('release');
  const save = { ...freshSave(), currentState: 'hub' };
  await page.addInitScript(save => localStorage.setItem('salt.save', JSON.stringify(save)), save);
  await page.goto('/?tier=webgl2');
  const entered = await page.evaluate(() => performance.now());
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.locator('#state')).toHaveText('hub');
  await waitForHubPreload(page, [...data, ...scripts], entered);
  await expectCachedCase(page, data, 'Open case one');
  await expect(page.getByRole('progressbar', { name: 'Loading progress', includeHidden: true })).toHaveJSProperty('value', 100);
});

test('release scene and collapse loaders reuse files warmed by the loading component', async ({ page }) => {
  const { data, scripts } = caseFiles('fixture');
  await page.goto('/tests/e2e/loading/fixture.html');
  const entered = await page.evaluate(() => performance.now());
  await page.getByText('Enter hub').click();
  await waitForHubPreload(page, [...data, ...scripts], entered);
  await page.goto('/?tier=webgl2');
  await expectCachedCase(page, data, 'Start');
});
