import { expect, test } from '@playwright/test';

declare global {
  interface Window { firstGameContext?: AudioContext; gameMeter?: AnalyserNode }
}

for (const input of ['key', 'pointer']) {
  test(`first ${input} press unlocks the game mix and the score loads after leaving title`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.addInitScript(() => {
      const Native = window.AudioContext;
      window.AudioContext = class extends Native {
        constructor(options?: AudioContextOptions) {
          super(options);
          window.firstGameContext ??= this;
        }
        override createWaveShaper() {
          const node = super.createWaveShaper();
          if (this === window.firstGameContext && !window.gameMeter) {
            window.gameMeter = this.createAnalyser();
            node.connect(window.gameMeter);
          }
          return node;
        }
      };
    });
    const scoreRequests: string[] = [];
    page.on('request', req => { if (/\/score-[^/]+\.js$/.test(req.url())) scoreRequests.push(req.url()); });
    // Chromium grants user activation to Playwright's waitForFunction. Let
    // audio initialize before polling the game so the first press stays real.
    const initialized = page.waitForEvent('console', message => message.text().startsWith('Systems: '));
    await page.goto('/?tier=webgl2');
    await initialized;
    await page.waitForFunction(() => window.__salt?.ready());
    await expect(page.locator('#state')).toHaveText('title');
    expect(await page.evaluate(() => window.firstGameContext?.state)).toBe('suspended');
    expect(scoreRequests).toHaveLength(0);

    if (input === 'key') await page.keyboard.press('Space');
    else await page.mouse.click(100, 100);
    await page.waitForFunction(() => window.firstGameContext?.state === 'running');
    await page.evaluate(() => window.__salt?.goto('hub'));
    await expect.poll(() => scoreRequests.length).toBe(1);
    // The hub has no active wind or impacts. Meter the first notes in the real game mix.
    await page.waitForFunction(() => {
      if (!window.gameMeter) return false;
      const samples = new Float32Array(window.gameMeter.fftSize);
      window.gameMeter.getFloatTimeDomainData(samples);
      return samples.some(s => Math.abs(s) > 0.01);
    });
    expect(errors).toEqual([]);
  });
}
