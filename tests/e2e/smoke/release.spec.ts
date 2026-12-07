import { expect, test } from '@playwright/test';

test('the release build reaches title with no page errors', async ({ page }) => {
  const errors: string[] = [];
  const logs: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => logs.push(message.text()));
  await page.goto(new URL('/?tier=webgl2', process.env.SALT_RELEASE_URL).href);
  await expect(page.locator('#state')).toHaveText('title');
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  expect(await page.evaluate(() => '__salt' in window)).toBe(false);
  expect(errors).toEqual([]);
  const systems = logs.find(message => message.startsWith('Systems: '));
  expect(systems).toBe('Systems: input, case, physics, world, vfx, scene, look, audio, ui');
  console.info(systems);
});
