import { expect, test } from '@playwright/test';

test('pausing freezes game time and stepping 60 ticks draws one second later', async ({ page }) => {
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready());
  const before = await page.evaluate(() => {
    const hook = window.__salt!;
    hook.pauseClock();
    return hook.gameTime();
  });
  await page.evaluate(() => new Promise<void>(resolve =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  ));
  expect(await page.evaluate(() => window.__salt!.gameTime())).toBe(before);
  const after = await page.evaluate(() => {
    const hook = window.__salt!;
    hook.goto('hub');
    const beforeDraw = hook.ready();
    hook.step(60);
    return { beforeDraw, drawn: hook.ready(), time: hook.gameTime() };
  });
  expect(after.beforeDraw).toBe(false);
  expect(after.drawn).toBe(true);
  expect(after.time - before).toBeCloseTo(1, 12);
});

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
  await expect(page.getByRole('img', { name: 'Pump-house diorama at dusk' })).toBeVisible();
  expect(await page.locator('canvas').evaluate(canvas =>
    canvas instanceof HTMLCanvasElement && canvas.getContext('webgl2') instanceof WebGL2RenderingContext,
  )).toBe(true);
  expect(errors).toEqual([]);

  const path = testInfo.outputPath('title-webgl2.png');
  await page.screenshot({ path });
  await testInfo.attach('WebGL 2 title', { path, contentType: 'image/png' });
});
