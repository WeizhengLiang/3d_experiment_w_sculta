// Capture the production case through its fixed-step test hook, using its opening camera.
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import sharp from 'sharp';
import { launchOptions } from '../../tests/e2e/smoke/chromium.ts';

const [base, destination = 'assets/fracture/case1-film.webp'] = process.argv.slice(2);
if (!base) throw new Error('Pass the URL of a VITE_TEST_HOOKS=1 game preview');
const track = JSON.parse(await readFile('public/assets/tracks/case1.json', 'utf8'));
const first = Math.min(...track.breaks.map(g => g.breakFrame));
const frames = [];
for (let f = first; f < track.frameCount; f += 10) frames.push(f);
if (frames.at(-1) !== track.frameCount - 1) frames.push(track.frameCount - 1);
const w = 320, h = 180, label = 22, columns = 5;
const images = [], labels = [];
const browser = await chromium.launch(launchOptions);
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, reducedMotion: 'reduce' });
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(new URL('?tier=webgl2', base).href);
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title');
  await page.evaluate(() => window.__salt.pauseClock());
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.waitForFunction(() => window.__salt.ready() && window.__salt.state() === 'storm');
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
  await page.addStyleTag({ content: '#hud, #ui { visibility: hidden }' });
  let previous = 0;
  for (const [i, frame] of frames.entries()) {
    await page.evaluate(count => window.__salt.step(count), frame - previous);
    previous = frame;
    if (!i && !await page.evaluate(() => window.__salt.events.some(e => e.type === 'break'))) {
      throw new Error('First release was not drawn');
    }
    const input = await sharp(await page.locator('#scene').screenshot()).resize(w, h).png().toBuffer();
    const left = i % columns * w, top = Math.floor(i / columns) * (h + label);
    images.push({ input, left, top });
    labels.push(`<text x="${left + 8}" y="${top + h + 16}">${frame}</text>`);
  }
} finally { await browser.close(); }
const width = columns * w, height = Math.ceil(frames.length / columns) * (h + label);
const svg = `<svg width="${width}" height="${height}"><g fill="#f9f5e8" font-family="sans-serif" font-size="14">${labels.join('')}</g></svg>`;
await sharp({ create: { width, height, channels: 3, background: '#261f1c' } })
  .composite([...images, { input: Buffer.from(svg), left: 0, top: 0 }]).webp({ quality: 88 }).toFile(destination);
console.log(`Captured ${frames.length} samples, frames ${first} through ${frames.at(-1)}`);
