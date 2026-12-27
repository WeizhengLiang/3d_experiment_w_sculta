import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { Scene } from 'three/webgpu';
import puzzle from '../../../content/cases/case2.json' with { type: 'json' };
import strings from '../../../content/strings/en.json' with { type: 'json' };
import { freshSave } from '../../../src/core/save';
import { beginStorm } from '../hub/begin';
import { examineClues } from '../hub/examine-clues';

const text: Record<string, string> = strings;
const startTime = new Date('2026-01-01T00:00:00Z');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const step = (page: Page, frames: number) => page.evaluate(n => window.__salt!.step(n), frames);

declare global {
  interface Window {
    __THREE_DEVTOOLS__: EventTarget;
    drawnHeights(ids: string[]): Record<string, number>;
  }
}

async function openCaravan(page: Page) {
  const save = freshSave();
  save.currentState = 'hub';
  save.casesSolved = ['pump-house'];
  await page.addInitScript(save => {
    localStorage.setItem('salt.save', JSON.stringify(save));
    // Three's scene observer lets the test sample meshes that reached the screen.
    window.__THREE_DEVTOOLS__ = new EventTarget();
    window.__THREE_DEVTOOLS__.addEventListener('observe', event => {
      if (!(event instanceof CustomEvent) || !event.detail.isScene) return;
      const scene: Scene = event.detail;
      window.drawnHeights = ids => {
        const heights: Record<string, number> = {};
        for (const id of ids) {
          const root = scene.getObjectByName(id);
          root?.traverseVisible(node => {
            const previous = node.onAfterRender;
            node.onAfterRender = function (...args) {
              previous.apply(this, args);
              if (args[2].type !== 'PerspectiveCamera') return;
              heights[id] = root.matrixWorld.elements[13];
              node.onAfterRender = previous;
            };
          });
        }
        window.__salt!.step(0);
        return heights;
      };
    });
  }, save);
  await page.clock.install({ time: startTime });
  await page.goto('/?tier=webgl2', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title', null, { timeout: 120_000 });
  await page.evaluate(() => window.__salt!.pauseClock());
  await button(page, 'Continue').click();
  await expect(page.getByRole('heading', { name: 'The salt works' })).toBeVisible();
  await page.getByRole('button', { name: /The caravan stop.*Open/i }).click();
  await beginStorm(page);
  await expect(page.locator('#state')).toHaveText('storm');
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
}

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function watchFall(page: Page, info: TestInfo) {
  const heights = (ids: string[]) => page.evaluate(ids => window.drawnHeights(ids), ids);
  const pieces = ['cart-bed', 'stall-canopy', 'stall-lintel-west'];
  const breaks = () => page.evaluate(() => window.__salt!.events.filter(e => e.type === 'break').map(e => e.payload.objectId));
  await step(page, 393);
  expect(await breaks()).toEqual([]);
  expect(await heights(['cart-frame', 'stall-frame', ...pieces])).toEqual({
    'cart-frame': expect.any(Number), 'stall-frame': expect.any(Number),
  });
  await step(page, 1); // Frame 394, the bearing gives way.
  expect(await breaks()).toEqual(['cart-bearing']);
  await step(page, 6);
  const impacts = () => page.evaluate(() => window.__salt!.events.filter(e => e.type === 'impact').map(e => e.payload.objectId));
  expect(await impacts()).toEqual([]);
  await step(page, 1); // Frame 401, the loose wheel hits.
  expect(await impacts()).toEqual(['cart-wheel-west']);
  await step(page, 8); // Frame 409, at stall release.
  expect(await breaks()).toEqual(['cart-bearing', 'cart-frame', 'stall-frame', 'stall-lintel']);
  const released = await heights(pieces);
  expect(released['cart-bed']).toBeGreaterThan(0.9);
  expect(released['stall-canopy']).toBeGreaterThan(2);
  expect(released['stall-lintel-west']).toBeCloseTo(2);
  await step(page, 140); // Frame 549, during the fall.
  const falling = await heights(pieces);
  for (const id of pieces) {
    expect(released[id] - falling[id], `${id} drop from frame 409 to 549 (m)`).toBeGreaterThan(0.5);
  }
  await capture(page, info, 'storm');
  await step(page, 69); // Frame 618, when the canopy has settled.
  const settled = await heights(pieces);
  expect(settled['stall-canopy']).toBeCloseTo(0.89, 2);
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'storm:phase').at(-1)?.payload.phase))
    .toBe('build');
  await step(page, 192); // Frame 810, as the peak arrives.
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'storm:phase').at(-1)?.payload.phase))
    .toBe('peak');
  const atPeak = await heights(pieces);
  for (const id of pieces) expect(atPeak[id], `${id} at peak`).toBeCloseTo(settled[id], 2);
  await step(page, 449);
  expect(await breaks()).not.toContain('storm-sand');
  await step(page, 1); // The sand goes down on the wreck at frame 1260.
  expect((await breaks()).at(-1)).toBe('storm-sand');
  await step(page, 540);
}

async function examineByPointer(page: Page) {
  const canvas = page.locator('#scene');
  async function examine(id: string, x: number, y: number) {
    await canvas.click({ position: { x, y } });
    const last = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'clue:found').at(-1));
    expect(last?.payload.clueId, `Clue at (${x}, ${y})`).toBe(id);
  }
  await examine('bed-drift', 403, 365);
  await examine('canopy-drift', 715, 456);
  await examine('whole-wheel', 413, 472);
  await examine('six-seals', 329, 323);
  await examine('trough-grit', 976, 309);
}

test('the stall pieces move in view between storm frames 394 and 480 (issue #24)', async ({ page }) => {
  await openCaravan(page);
  await step(page, 393);
  const pieces = ['stall-canopy', 'stall-lintel-west'];
  // Sample every tenth frame. Each step call draws once and each height sample draws once,
  // so one sample per frame exceeds the test limit on CI's software renderer.
  const frames: Record<string, number>[] = [];
  let at = 393;
  for (const frame of [394, 404, 414, 424, 434, 444, 454, 464, 474, 480]) {
    await step(page, frame - at);
    at = frame;
    frames.push(await page.evaluate(ids => window.drawnHeights(ids), pieces));
  }

  for (const id of pieces) {
    const heights = frames.map(frame => frame[id]).filter(Number.isFinite);
    expect(heights.length, `${id} drawn in the issue window`).toBeGreaterThan(1);
    const travel = Math.max(...heights) - Math.min(...heights);
    console.info(`${id} vertical travel during frames 394–480: ${travel.toFixed(3)} m`);
    expect.soft(travel, `${id} vertical travel in metres`).toBeGreaterThan(0.01);
  }
});

for (const retry of [false, true]) {
  test(retry ? 'the trader’s gust explanation gets a retry before the correct result' : 'the player solves the caravan stop from the hub', async ({ page }, info) => {
    await openCaravan(page);
    if (retry) await step(page, 1800);
    else await watchFall(page, info);
    await expect(page.locator('#state')).toHaveText('investigate');
    await step(page, 0);
    if (!retry) await capture(page, info, 'investigate');
    if (retry) await examineClues(page, puzzle.clues);
    else await examineByPointer(page);
    await button(page, 'Notebook').click();
    for (const clue of puzzle.clues) await expect(page.getByText(text[clue.textId], { exact: true })).toBeVisible();
    await button(page, 'Back').click();
    for (const actor of puzzle.characters) {
      await button(page, 'Talk to ' + text[actor.nameId]).click();
      for (const [index, line] of puzzle.statements.filter(s => s.characterId === actor.id).entries()) {
        if (index) await button(page, 'Next statement').click();
        await expect(page.getByText(text[line.textId], { exact: true })).toBeVisible();
      }
      await button(page, 'Back').click();
    }
    await button(page, 'Deduction board').click();
    for (const [claim, clue] of [
      ['after-the-front', 'bed-drift'], ['split-rim', 'whole-wheel'], ['burst-sacks', 'six-seals'],
    ]) {
      await page.locator(`[data-evidence="${claim}"]`).click();
      await page.locator(`[data-evidence="${clue}"]`).click();
    }
    if (retry) {
      await page.getByRole('radio', { name: text['caravan.cause.gust'] }).check();
      await button(page, 'Submit deduction').click();
      await expect(page.getByRole('status')).toHaveText(text['caravan.feedback.retry']);
      await expect(page.locator('#state')).toHaveText('deduce');
    }
    await page.getByRole('radio', { name: text['caravan.cause.early'] }).check();
    await button(page, 'Submit deduction').click();
    await expect(page.getByRole('heading', { name: 'Case result' })).toBeVisible();
    await expect(page.getByText(text['caravan.feedback.correct'], { exact: true })).toBeVisible();
    expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'deduction:result').map(e => e.payload.correct)))
      .toEqual(retry ? [false, true] : [true]);
    if (!retry) await capture(page, info, 'result');
    await button(page, 'Return to salt works').click();
    await expect(page.getByRole('button', { name: /The caravan stop.*Solved/i })).toBeEnabled();
    await expect(page.getByRole('button', { name: /The beacon tower.*Open/i })).toBeEnabled();
  });
}
