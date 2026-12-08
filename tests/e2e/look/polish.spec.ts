import { writeFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { qualityTiers } from '../../../src/core/tier';
import { restrictedMac } from '../smoke/chromium';
import type {} from './probe';

test.use({ viewport: { width: 1280, height: 720 } });

for (const tier of qualityTiers) {
  test(`miniature surfaces and silhouette on ${tier}`, async ({ page }, info) => {
    await page.route('**/src/main.ts', route => route.fulfill({
      contentType: 'text/javascript',
      body: 'import "/tests/e2e/look/probe.ts"; import "/src/main.ts?look-test";',
    }));
    await page.goto(`/?tier=${tier}&readback=${Number(restrictedMac)}`);
    await page.waitForFunction(() => window.__salt?.ready());
    test.skip(tier !== 'webgl2' && await page.evaluate(() => window.__salt?.tier === 'webgl2'), 'WebGPU unavailable');
    // Measure the 3D scene only: the HUD and the UI overlay draw sharp text over the canvas.
    for (const layer of ['#hud', '#ui']) {
      await page.locator(layer).evaluate(el => { el.setAttribute('hidden', ''); });
    }
    const gpuMs = await page.evaluate(() => window.lookProbe.gpuFrameMs());
    console.info(`${tier} 1280×720 dusk, median GPU render time: ${gpuMs ?? 'timestamp unavailable'} ms`);
    const capture = async (name: string) => {
      const selector = await page.evaluate(() => window.lookProbe.capture());
      return (await page.locator(selector).screenshot({ path: info.outputPath(name + '.png') })).toString('base64');
    };
    const crop = async (png: string, name: string, x: number, y: number, w: number, h: number, zoom: number) => {
      const data = await page.evaluate(async ({ png, x, y, w, h, zoom }) => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + png;
        await img.decode();
        const canvas = document.createElement('canvas');
        canvas.width = w * zoom;
        canvas.height = h * zoom;
        const context = canvas.getContext('2d')!;
        context.imageSmoothingEnabled = false;
        context.drawImage(img, x, y, w, h, 0, 0, canvas.width, canvas.height);
        return canvas.toDataURL().split(',')[1];
      }, { png, x, y, w, h, zoom });
      await writeFile(info.outputPath(name + '.png'), Buffer.from(data, 'base64'));
    };
    const title = await capture('title');
    await crop(title, 'edge-4x', 605, 156, 168, 76, 4);

    await page.evaluate(() => window.lookProbe.silhouette(true));
    const mask = await capture('silhouette');
    const edge = await page.evaluate(async png => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + png;
      await img.decode();
      const canvas = document.createElement('canvas');
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext('2d')!;
      ctx.drawImage(img, 0, 0);
      // Cross the white cube's upper edge once in each column against black sky.
      const { data, width, height } = ctx.getImageData(630, 0, 150, 330);
      let mixed = 0, crossings = 0;
      for (let x = 0; x < width; x++) {
        for (let y = 1; y < height; y++) {
          const i = (y * width + x) * 4;
          if (data[i] > 3 && data[i] < 252) mixed++;
          if (data[i] >= 128 && data[i - 4 * width] < 128) crossings++;
        }
      }
      return { transitions: crossings, meanFringePixels: mixed / width };
    }, mask);
    await page.evaluate(() => window.lookProbe.silhouette(false));
    await page.evaluate(() => window.lookProbe.frameMetreBox());
    const metre = await capture('metre-box');
    await crop(metre, 'clay-3x', 491, 328, 180, 108, 3);
    await page.evaluate(() => window.lookProbe.frameSalt());
    const salt = await capture('salt');
    await crop(salt, 'salt-3x', 495, 322, 230, 140, 3);
    console.info(`${tier} silhouette: ${edge.meanFringePixels} intermediate pixels per column`);
    expect(edge.transitions).toBe(150);
    expect(edge.meanFringePixels).toBeLessThanOrEqual(1);
  });
}
