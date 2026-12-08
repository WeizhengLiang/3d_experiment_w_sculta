import { expect, test } from '@playwright/test';
import { resolve } from 'node:path';
import type { Mesh } from 'three/webgpu';
import pump from '../../../content/dioramas/pump-house.json' with { type: 'json' };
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
    window.sceneProbe.draw(1);
    const afterTick = camera.position.x;
    clock.step(180);
    window.sceneProbe.draw(1);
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

for (const yaw of [-60, 0, 60]) {
  test(`Tab crosses the three boxes from left to right at yaw ${yaw}`, async ({ page }, info) => {
    await page.evaluate(() => {
      const { settings, events } = window.sceneFixture;
      events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: true } } });
    });
    for (let turn = 0; turn < Math.abs(yaw) / 5; turn++) {
      await page.keyboard.press(yaw < 0 ? 'ArrowLeft' : 'ArrowRight');
    }
    await expect(page.locator('#view')).toContainText(`Yaw ${yaw}°`);
    for (const id of ['left', 'middle', 'right']) {
      await page.keyboard.press('Tab');
      await expect(page.locator('canvas')).toHaveAttribute('data-hover', id);
    }
    const path = info.outputPath(`tab-yaw-${yaw}.png`);
    await page.screenshot({ path });
    await info.attach(`Tab order at ${yaw}°`, { path, contentType: 'image/png' });
  });
}

test('Tab enters the canvas natively, leaves both ends, and Escape returns to the overlay', async ({ page }) => {
  const canvas = page.locator('canvas');
  const button = page.getByRole('button', { name: 'Notebook' });
  await page.keyboard.press('Tab');
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveAttribute('data-hover', 'left');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await expect(button).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(canvas).toBeFocused();
  await expect(canvas).toHaveAttribute('data-hover', 'right');
  await page.keyboard.press('Escape');
  await expect(button).toBeFocused();

  // With the same overlay earlier in document order, Shift+Tab must yield at the first box.
  await page.evaluate(() => document.querySelector('canvas')!.before(window.sceneFixture.uiRoot));
  await button.focus();
  await page.keyboard.press('Tab');
  await expect(canvas).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(button).toBeFocused();
});

test('the lowest orbit keeps the eye at least half a metre above the ground', async ({ page }, info) => {
  await page.evaluate(() => {
    const { settings, events } = window.sceneFixture;
    events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: true } } });
  });
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
  expect(await page.evaluate(() => window.sceneFixture.camera.position.y)).toBeGreaterThanOrEqual(0.5);
  const path = info.outputPath('camera-floor.png');
  await page.screenshot({ path });
  await info.attach('Lowest orbit', { path, contentType: 'image/png' });
});

test('the loaded model bounds keep the camera outside an occupied orbit position', async ({ page }) => {
  await page.route('**/content/dioramas/obstacle.json', route => route.fulfill({
    json: { ...fixture, id: 'obstacle', camera: { ...fixture.camera, pitchDeg: 0 },
      models: [...fixture.models, { ...fixture.models[0], id: 'obstacle', at: [0, 0.75, 11], rotDeg: [0, 0, 0] }] },
  }));
  const [x, y, z] = await page.evaluate(async () => {
    await window.sceneFixture.services.get('diorama').load('obstacle');
    return window.sceneFixture.camera.position.toArray();
  });
  expect(Math.max(Math.abs(x), Math.abs(y - 0.75), Math.abs(z - 11))).toBeGreaterThan(0.75);
});

test('live look materials stay constant across five reloads', async ({ page }) => {
  const counts = await page.evaluate(async () => {
    const { materialCounts } = window.sceneProbe;
    const counts = [materialCounts()];
    for (let i = 0; i < 5; i++) {
      await window.sceneFixture.services.get('diorama').load('three-boxes');
      counts.push(materialCounts());
    }
    return counts;
  });
  expect(counts.map(count => count.live)).toEqual([3, 3, 3, 3, 3, 3]);
  expect(counts.at(-1)?.created).toBe(3);
});

test('a stationary pointer raycasts again only when the drawn view changes', async ({ page }) => {
  const canvas = page.locator('canvas');
  await canvas.hover();
  await expect(canvas).toHaveAttribute('data-hover', 'middle');
  const counts = await page.evaluate(() => {
    const { clock, camera, services, settings, events } = window.sceneFixture;
    clock.pause();
    const model = services.get('diorama').object('middle')!;
    let casts = 0;
    const intersect = model.raycast;
    model.raycast = function (...args) { casts++; return intersect.apply(this, args); };
    for (let i = 0; i < 60; i++) window.sceneProbe.draw(clock.alpha);
    const idle = casts;
    camera.fov -= 1;
    camera.updateProjectionMatrix();
    window.sceneProbe.draw(clock.alpha);
    const projected = casts;
    events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: true } } });
    services.get('picking').focus('right');
    window.sceneProbe.draw(clock.alpha);
    const moved = casts;
    window.sceneProbe.draw(clock.alpha);
    return [idle, projected, moved, casts];
  });
  expect(counts).toEqual([0, 1, 2, 2]);
});

test('an invalid manifest identifies the request and lists its field errors', async ({ page }) => {
  await page.route('**/content/dioramas/invalid.json', route => route.fulfill({
    json: { ...fixture, id: 'invalid', light: 'noon', models: [{ ...fixture.models[0], material: 'paper' }] },
  }));
  const error = await page.evaluate(() => window.sceneFixture.services.get('diorama').load('invalid')
    .then(() => '', (error: Error) => error.message));
  expect(error).toMatch(/diorama invalid.*content\/dioramas\/invalid\.json/i);
  expect(error).toMatch(/models(?:\.0|\[0\])\.material.*clay/);
  expect(error).toMatch(/light.*calm/);
  expect(error).not.toContain('"code"');
});

test('render alpha interpolates the camera between ticks and redraws at the paused pose', async ({ page }) => {
  const samples = await page.evaluate(() => {
    const { clock, services, camera, settings, events } = window.sceneFixture;
    const { draw } = window.sceneProbe;
    events.emit({ type: 'settings:change', payload: { settings: { ...settings.load(), reducedMotion: false } } });
    clock.pause();
    const start = camera.position.x;
    services.get('picking').focus('right');
    clock.step(1);
    const at = (alpha: number) => { draw(alpha); return camera.position.x; };
    const poses = [at(0), at(0.25), at(0.5), at(1)];
    camera.position.x = -100; // The next paused frame must still draw the rig's pose.
    return { start, poses, paused: at(0.5) };
  });
  const [previous, quarter, half, current] = samples.poses;
  expect(previous).toBeCloseTo(samples.start);
  expect(current).toBeGreaterThan(previous);
  expect(quarter).toBeCloseTo(previous + (current - previous) / 4);
  expect(half).toBeCloseTo((previous + current) / 2);
  expect(samples.paused).toBeCloseTo(half);
});

test('pointer hover and keyboard focus outline and announce the object', async ({ page }, info) => {
  const canvas = page.locator('canvas');
  await canvas.hover();
  await expect(canvas).toHaveAttribute('data-hover', 'middle');
  const live = page.locator('[aria-live="polite"]');
  await expect.soft(live).toHaveText('Broken beam end');
  expect(await canvas.getAttribute('title')).toBeNull();
  // The outline adds rendered line segments independently of the material colour.
  const lines = () => page.evaluate(() => window.sceneFixture.renderer.info.render.lines);
  await expect.poll(lines).toBeGreaterThan(0);
  const path = info.outputPath('hover-outline.png');
  await page.screenshot({ path });
  await info.attach('Middle box with pointer highlight', { path, contentType: 'image/png' });
  await canvas.hover({ position: { x: 10, y: 10 } });
  await expect(live).toHaveText('');
  await expect.poll(lines).toBe(0);
  await page.keyboard.press('Tab');
  await expect(live).toHaveText('Ivo');
  await expect.poll(lines).toBeGreaterThan(0);
});

test('detaching or hiding a focused object clears its hover, speech and selection', async ({ page }) => {
  await page.keyboard.press('Tab');
  const canvas = page.locator('canvas');
  await expect(canvas).toHaveAttribute('data-hover', 'left');
  const live = page.locator('[aria-live]');
  await page.evaluate(() => {
    const { services } = window.sceneFixture;
    services.get('diorama').object('left')!.removeFromParent();
    services.get('picking').focus('left');
    window.sceneProbe.draw(1);
  });
  expect.soft(await live.textContent()).toBe('');
  await page.keyboard.press('Enter');
  expect.soft(await canvas.getAttribute('data-select')).toBeNull();
  await page.evaluate(() => {
    const { services } = window.sceneFixture;
    const middle = services.get('diorama').object('middle')!;
    for (const child of middle.children) child.visible = false;
    services.get('diorama').object('right')!.position.y = -10000;
    window.sceneProbe.draw(1);
  });
  expect(await canvas.evaluate(el => el.tabIndex)).toBe(-1);
});

test('small target assistance yields to a direct hit on the neighbouring box', async ({ page }) => {
  const { x, y } = await page.evaluate(() => {
    const { camera, services, renderer } = window.sceneFixture;
    const canvas = renderer.domElement;
    const middle = services.get('diorama').object('middle')!;
    const left = services.get('diorama').object('left')!;
    const centre = middle.getWorldPosition(middle.position.clone()).project(camera);
    const y = Math.round((1 - centre.y) * canvas.clientHeight / 2);
    let x = Math.round((1 + centre.x) * canvas.clientWidth / 2);
    // Find the silhouette at this height, then place a tiny box eight pixels outside it.
    do {
      canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x++, clientY: y, isPrimary: true }));
    } while (canvas.dataset.hover === 'middle');
    const target = centre.set(2 * (x + 8) / canvas.clientWidth - 1, 1 - 2 * y / canvas.clientHeight, centre.z);
    left.position.copy(target.unproject(camera));
    left.scale.setScalar(0.01);
    window.sceneProbe.draw(1);
    return { x, y };
  });
  await page.mouse.move(x + 16, y);
  await expect(page.locator('canvas')).toHaveAttribute('data-hover', 'left', { timeout: 1000 });
  await page.mouse.move(x - 4, y);
  await expect(page.locator('canvas')).toHaveAttribute('data-hover', 'middle');
});

test('a named piece resolves to the detached GLB shard and reloads without a second transfer', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', request => {
    if (new URL(request.url()).pathname.endsWith('/assets/pieces/pump-house.glb')) requests.push(request.url());
  });
  const model = { ...pump.models[0], breakable: { ...pump.models[0].breakable,
    clickablePieces: { 'mainBeam-01': 'pump.object.beamEnd' } } };
  await page.route('**/content/dioramas/shards.json', route => route.fulfill({
    json: { ...fixture, id: 'shards', models: [model] },
  }));
  await page.evaluate(async () => {
    const { services, scene } = window.sceneFixture;
    const diorama = services.get('diorama');
    await diorama.load('shards');
    await diorama.load('shards');
    const shard = diorama.object('mainBeam-01')!;
    if (shard.parent) throw new Error('Clue attached before its break');
    diorama.object('pump-house')!.add(shard);
    window.sceneProbe.draw(1);
    if (scene.getObjectByName('mainBeam-01') !== shard) throw new Error('Clue lookup changed');
  });
  const faceMaterials = () => page.evaluate(() => {
    const shard = window.sceneFixture.services.get('diorama').object('mainBeam-01')!;
    const faces: string[] = [];
    shard.traverse(node => {
      if ('isMesh' in node) faces.push(...[(node as Mesh).material].flat().map(material => material.uuid));
    });
    return faces;
  });
  const beforeFocus = await faceMaterials();
  await page.keyboard.press('Tab');
  await expect(page.locator('canvas')).toHaveAttribute('data-hover', 'mainBeam-01', { timeout: 1000 });
  expect(beforeFocus.length).toBeGreaterThan(1);
  expect(await faceMaterials()).toEqual(beforeFocus);
  expect(requests).toHaveLength(1);
});

test('a foreground model still blocks a larger clickable behind it', async ({ page }) => {
  await page.evaluate(() => {
    const { camera, services } = window.sceneFixture;
    const diorama = services.get('diorama');
    const occluder = diorama.object('right')!;
    occluder.position.copy(diorama.object('middle')!.position).lerp(camera.position, 0.3);
    occluder.scale.setScalar(2);
    services.get('picking').setClickable(['middle']);
    window.sceneProbe.draw(1);
  });
  await page.locator('canvas').hover();
  await expect(page.locator('[aria-live]')).toHaveText('', { timeout: 1000 });
});
