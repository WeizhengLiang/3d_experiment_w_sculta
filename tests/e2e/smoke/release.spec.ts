import { expect, test } from '@playwright/test';

test('the release build reaches title with no page errors', async ({ page }) => {
  const errors: string[] = [];
  const logs: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => logs.push(message.text()));
  const started = Date.now();
  await page.goto(new URL('/?tier=webgl2', process.env.SALT_RELEASE_URL).href);
  // Release builds carry no state label: the title heading marks arrival.
  await expect(page.getByRole('heading', { name: 'After the Salt Storm' })).toBeVisible();
  await expect(page.locator('#state')).toHaveCount(0);
  // Recorded so CI shows the boot-time trend; the budget lives in docs/bar.md.
  console.info(`Release build reached title in ${Date.now() - started} ms`);
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  expect(await page.evaluate(() => '__salt' in window)).toBe(false);
  expect(errors).toEqual([]);
  const systems = logs.find(message => message.startsWith('Systems: '));
  expect(systems).toBe('Systems: input, case, physics, world, vfx, scene, look, audio, ui');
  console.info(systems);
});
