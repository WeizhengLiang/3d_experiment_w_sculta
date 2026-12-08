import { expect, test } from '@playwright/test';
import { qualityTiers } from '../../../src/core/tier';
import type {} from './probe';
import { restrictedMac } from '../smoke/chromium';

async function analyzeImage(encoded: string) {
  const img = new Image();
  img.src = 'data:image/png;base64,' + encoded;
  await img.decode();
  const canvas = document.createElement('canvas');
  canvas.width = img.width;
  canvas.height = img.height;
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(img, 0, 0);
  const [u, v] = window.lookProbe.clayCenter;
  const clay = ctx.getImageData(Math.floor(u * img.width) - 4, Math.floor(v * img.height) - 4, 9, 9).data;
  const sum = [0, 0, 0];
  for (let i = 0; i < clay.length; i += 4) {
    for (let channel = 0; channel < 3; channel++) sum[channel] += clay[i + channel];
  }
  const image = ctx.getImageData(0, 0, img.width, img.height).data;
  const tones = new Set<number>();
  for (let i = 0; i < image.length; i += 4 * 47) {
    tones.add(Math.round((image[i] + image[i + 1] + image[i + 2]) / 12));
  }
  // Measure local contrast over the two lit box faces around the focus target.
  const patch = ctx.getImageData(Math.floor(u * img.width) - 60, Math.floor(v * img.height) - 30, 120, 60).data;
  let contrast = 0;
  for (let y = 1; y < 60; y++) {
    for (let x = 1; x < 120; x++) {
      const i = (y * 120 + x) * 4;
      contrast += (patch[i] - patch[i - 4]) ** 2 + (patch[i] - patch[i - 480]) ** 2;
    }
  }
  return { contrast, clay: sum.map(value => Math.round(value / 81)), tones: tones.size };
}

for (const tier of qualityTiers) {
  test(`clay test scene under three light presets on ${tier}`, async ({ page }, info) => {
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.route('**/src/main.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: 'import "/tests/e2e/look/probe.ts"; import "/src/main.ts?look-test";',
    }));
    await page.goto(`/?tier=${tier}&readback=${Number(restrictedMac)}`);
    await page.waitForFunction(() => window.__salt?.ready());
    const actualTier = await page.evaluate(() => window.__salt?.tier);
    test.skip(tier !== 'webgl2' && actualTier === 'webgl2', 'WebGPU adapter unavailable');
    expect(actualTier).toBe(tier);
    await expect(page.getByRole('alert')).toHaveCount(0);
    // Measure the 3D scene only: the HUD and the UI overlay draw sharp text over the canvas.
    for (const layer of ['#hud', '#ui']) {
      await page.locator(layer).evaluate(el => { el.setAttribute('hidden', ''); });
    }
    const colors = [];
    let focusedContrast = 0;
    for (const preset of ['calm', 'storm', 'dusk'] as const) {
      const frameMs = await page.evaluate(preset => {
        window.lookProbe.setLight(preset, 0);
        return window.lookProbe.measure();
      }, preset);
      const path = info.outputPath(`${tier}-${preset}.png`);
      const selector = await page.evaluate(() => window.lookProbe.capture());
      const png = await page.locator(selector).screenshot({ path });
      await info.attach(`${tier} ${preset}`, { path, contentType: 'image/png' });
      const pixels = await page.evaluate(analyzeImage, png.toString('base64'));
      expect(pixels.tones).toBeGreaterThan(15);
      expect(Math.max(...pixels.clay)).toBeGreaterThan(24);
      expect(pixels.clay[0]).toBeGreaterThan(pixels.clay[2]);
      focusedContrast = pixels.contrast;
      colors.push(pixels.clay.join(','));
      console.info(`${tier} ${preset} 960x600: ${frameMs.toFixed(1)} ms/frame (stats-gl, GPU synchronized)`);
    }
    expect(new Set(colors).size).toBe(3);
    await page.evaluate(() => window.lookProbe.setFocus([6, 6, 8]));
    const selector = await page.evaluate(() => window.lookProbe.capture());
    const blurred = await page.locator(selector).screenshot();
    const defocused = await page.evaluate(analyzeImage, blurred.toString('base64'));
    expect(defocused.contrast).toBeLessThan(focusedContrast * 0.9);

    for (const kind of ['cloth', 'metal'] as const) {
      await page.evaluate(kind => {
        window.lookProbe.setFocus([0, 1, 0]);
        window.lookProbe.setLight('calm');
        window.lookProbe.swatch(kind, '#408acd');
      }, kind);
      await page.evaluate(() => window.lookProbe.capture());
      const swatch = await page.locator(selector).screenshot();
      const { clay: [red, , blue] } = await page.evaluate(analyzeImage, swatch.toString('base64'));
      expect(blue).toBeGreaterThan(red + 10);
    }
    // lookProbe.measure() renders GPU-synchronised frames inside one evaluate call. On a software
    // renderer that holds the main thread past the stability watchdog's 10 s limit (#29), so the
    // watchdog reports a hang the probe caused. Every other error still fails the test.
    expect(errors.filter(error => !/^\[game-error\] \S+ \S+ hang Error No game frame for \d+ ms/.test(error))).toEqual([]);
  });
}
