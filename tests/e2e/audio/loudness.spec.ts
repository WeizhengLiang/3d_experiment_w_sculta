import { expect, test } from '@playwright/test';

declare global {
  interface Window { loadAudioTests(): Promise<typeof import('./render')> }
}

test.beforeEach(async ({ page }) => {
  // Repeat the same noise and strike detuning on every measurement run.
  await page.addInitScript(() => {
    let seed = 5319;
    Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32);
  });
  await page.goto('/tests/e2e/audio/fixture.html');
});

test('renders every cue through the game master at full settings', async ({ page }) => {
  const rows = await page.evaluate(async () => (await window.loadAudioTests()).renderCues());
  // RMS in dBFS, over the entire stereo render including attack, decay and rests.
  const ranges = {
    wind: [-38, -21], impact: [-37, -24], break: [-33, -22],
    ui: [-34, -23], voice: [-31, -23], score: [-34, -28], mix: [-20, -10],
  };
  console.table(rows.map(({ category, cue, peak, rms }) => ({
    category, cue, 'peak dBFS': peak.toFixed(1), 'RMS dBFS': rms.toFixed(1),
  })));
  expect(rows).toHaveLength(30);
  for (const row of rows) {
    const [min, max] = ranges[row.category];
    expect(row.peak, row.cue).toBeLessThanOrEqual(-1);
    expect(row.rms, row.cue).toBeGreaterThanOrEqual(min);
    expect(row.rms, row.cue).toBeLessThanOrEqual(max);
  }
});

test('the effects, voice, music and master sliders silence their sources', async ({ page }) => {
  const peaks = await page.evaluate(async () => (await window.loadAudioTests()).renderMuted());
  expect(peaks).toEqual([0, 0, 0, 0]);
});

test('changing both effects and master to half volume quarters the next click', async ({ page }) => {
  const ratio = await page.evaluate(async () => (await window.loadAudioTests()).changeSliders());
  expect(ratio).toBeCloseTo(0.25, 4);
});

test('storm intensity, listener direction, impact speed and the shared voice cap affect the output', async ({ page }) => {
  const { breeze, gale, left, right, soft, hard, accepted } =
    await page.evaluate(async () => (await window.loadAudioTests()).renderDynamics());
  expect(gale - breeze).toBeGreaterThan(8);
  expect(left).toBeGreaterThan(15);
  expect(right).toBeGreaterThan(15);
  expect(hard - soft).toBeGreaterThan(8);
  expect(accepted).toBe(12);
});
