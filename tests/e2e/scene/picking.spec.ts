import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import fixture from '../../unit/scene/fixtures/three-boxes.json' with { type: 'json' };

test.beforeEach(async ({ page }) => {
  await page.route('**/content/dioramas/three-boxes.json', route => route.fulfill({ json: fixture }));
  await page.goto('/tests/e2e/scene/fixture.html');
  await expect(page.locator('canvas')).toHaveAttribute('data-loaded', 'three-boxes');
});

test('Tab reaches three meshopt boxes in screen order, Enter selects, and the pointer picks the hovered box', async ({ page }, info) => {
  const canvas = page.locator('canvas');
  for (const id of ['left', 'middle', 'right']) {
    await page.keyboard.press('Tab');
    await expect(canvas).toHaveAttribute('data-hover', id);
    await page.keyboard.press('Enter');
    await expect(canvas).toHaveAttribute('data-select', id);
  }
  await page.keyboard.press('Shift+Tab');
  await expect(canvas).toHaveAttribute('data-hover', 'middle');
  await page.keyboard.press('Shift+Tab');
  await expect(canvas).toHaveAttribute('data-hover', 'left');
  await canvas.hover();
  await expect(canvas).toHaveAttribute('data-hover', 'middle');
  await canvas.click();
  await expect(canvas).toHaveAttribute('data-select', 'middle');
  const path = info.outputPath('hovered-middle.png');
  await canvas.screenshot({ path });
  await info.attach('Middle box under the pointer', { path, contentType: 'image/png' });
  await canvas.hover({ position: { x: 12, y: 12 } });
  await expect(canvas).toHaveAttribute('data-hover', '');
});

test('service focus uses the game clock and camera controls honor reduced motion', async ({ page }) => {
  const motion = await page.evaluate(() => {
    const { services, clock, camera, settings, events } = window.sceneFixture;
    clock.pause();
    events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: false } } });
    const picking = services.get('picking');
    const initial = camera.position.x;
    picking.focus('right');
    const beforeTick = camera.position.x;
    clock.step(1);
    const afterTick = camera.position.x;
    clock.step(180);
    const settled = camera.position.x;
    events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: true } } });
    picking.focus(null);
    return { initial, beforeTick, afterTick, settled, reset: camera.position.x };
  });
  expect(motion.beforeTick).toBe(motion.initial);
  expect(motion.afterTick).toBeGreaterThan(motion.initial);
  expect(motion.afterTick).toBeLessThan(motion.settled);
  expect(motion.settled).toBeCloseTo(2.6);
  expect(motion.reset).toBeCloseTo(motion.initial);
  await page.keyboard.press('d');
  expect(await page.evaluate(() => window.sceneFixture.camera.position.x)).toBeGreaterThan(motion.initial);
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => window.sceneFixture.camera.position.x)).toBeCloseTo(motion.initial);
  const distance = () => page.evaluate(() => window.sceneFixture.camera.position.z);
  const before = await distance();
  await page.keyboard.press('+');
  expect(await distance()).toBeLessThan(before);
  await page.keyboard.press('-');
  expect(await distance()).toBeCloseTo(before);
});

test('a missing manifest reports its HTTP error and preserves the loaded dimensions', async ({ page }) => {
  await page.route('**/content/dioramas/missing.json', route => route.fulfill({ status: 404 }));
  await expect(page.evaluate(() => window.sceneFixture.services.get('diorama').load('missing')))
    .rejects.toThrow(/missing.*404/);
  expect(await page.evaluate(() => window.sceneFixture.services.get('diorama').current()?.sizeM))
    .toEqual(fixture.sizeM);
});

test('failed and superseded loads preserve the newest complete scene and its clickables', async ({ page }) => {
  await page.route('**/content/dioramas/broken.json', route => route.fulfill({
    json: { ...fixture, id: 'broken', models: [fixture.models[1], { ...fixture.models[0], url: '/missing.glb' }] },
  }));
  await page.route('**/missing.glb', route => route.fulfill({ status: 404 }));
  const failed = await page.evaluate(async () => {
    const diorama = window.sceneFixture.services.get('diorama');
    const original = diorama.object('left');
    try { await diorama.load('broken'); } catch {
      return diorama.current()?.id === 'three-boxes' && diorama.object('left') === original;
    }
    return false;
  });
  expect(failed).toBe(true);

  // Hold the older request at the network boundary until the replacement has been installed.
  let release!: () => void;
  const slow = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/content/dioramas/slow.json', route => route.fulfill({
    json: { ...fixture, id: 'slow', models: [{ ...fixture.models[1], url: '/slow-box.glb' }] },
  }));
  await page.route('**/slow-box.glb', async route => {
    await slow;
    await route.fulfill({ path: resolve('tests/unit/scene/fixtures/box.glb'), contentType: 'model/gltf-binary' });
  });
  await page.route('**/content/dioramas/next.json', route => route.fulfill({
    json: { ...fixture, id: 'next', models: [fixture.models[0]] },
  }));
  const requested = page.waitForRequest('**/slow-box.glb');
  const older = page.evaluate(() => window.sceneFixture.services.get('diorama').load('slow')
    .then(() => 'loaded', (error: unknown) => error instanceof Error && error.name));
  await requested;
  try {
    await page.evaluate(() => window.sceneFixture.services.get('diorama').load('next'));
  } finally {
    release();
  }
  expect(await older).toBe('AbortError');
  expect(await page.evaluate(() => {
    const { services, scene } = window.sceneFixture;
    const diorama = services.get('diorama');
    return [diorama.current()?.id, Boolean(diorama.object('left')), Boolean(scene.getObjectByName('three-boxes'))];
  })).toEqual(['next', false, false]);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.locator('canvas')).toHaveAttribute('data-select', 'right');
});
