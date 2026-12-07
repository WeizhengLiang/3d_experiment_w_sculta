import { expect, test } from '@playwright/test';

test('the preview draws the title scene with the WebGL 2 backend', async ({ page }, testInfo) => {
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready());
  const title = await page.evaluate(() => {
    const hook = window.__salt;
    if (!hook) throw new Error('Missing test hook on the preview build');
    return { state: hook.state(), tier: hook.tier, build: hook.buildId };
  });
  expect(title).toEqual({ state: 'title', tier: 'webgl2', build: expect.any(String) });
  await expect(page.locator('#state')).toHaveText('title');
  expect(title.build.length).toBeGreaterThan(0);
  await expect(page.locator('#build')).toContainText(title.build);
  await expect(page.getByRole('img', { name: 'Clay box on a ground plane' })).toBeVisible();
  expect(await page.locator('canvas').evaluate(canvas =>
    canvas instanceof HTMLCanvasElement && canvas.getContext('webgl2') instanceof WebGL2RenderingContext,
  )).toBe(true);
  expect(errors).toEqual([]);

  const path = testInfo.outputPath('title-webgl2.png');
  await page.screenshot({ path });
  await testInfo.attach('WebGL 2 title', { path, contentType: 'image/png' });
});
