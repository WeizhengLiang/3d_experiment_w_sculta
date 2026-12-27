import { readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import type { Mesh, PerspectiveCamera, Scene } from 'three/webgpu';
import case1 from '../../../content/cases/case1.json' with { type: 'json' };
import case2 from '../../../content/cases/case2.json' with { type: 'json' };
import puzzle from '../../../content/cases/case3.json' with { type: 'json' };
import hub from '../../../content/dioramas/hub.json' with { type: 'json' };
import enContent from '../../../content/strings/en.json' with { type: 'json' };
import zhContent from '../../../content/strings/zh-Hans.json' with { type: 'json' };
import en from '../../../src/ui/strings.en.json' with { type: 'json' };
import zh from '../../../src/ui/strings.zh-Hans.json' with { type: 'json' };
import { freshSave, type SaveData } from '../../../src/core/save';
import { beginStorm } from '../hub/begin';
import { examineClues } from '../hub/examine-clues';

type Listening = Window & { spoken?: string[] };
type Language = 'en' | 'zh-Hans';
type Box = { left: number; top: number; right: number; bottom: number };

declare global {
  interface Window {
    __THREE_DEVTOOLS__: EventTarget;
    /** Whether the named node is in the drawn scene with every ancestor visible. */
    shown(id: string): boolean;
    /** The named node's meshes, through the camera of the last drawn frame, in page pixels. */
    screenBox(id: string): Box | null;
    /** Whether the last drawn frame was moved or scaled to clear the ending caption. */
    reframed(): boolean;
  }
}

const startTime = new Date('2026-01-01T00:00:00Z');
const cases = [case1, case2, puzzle];
const replayed = hub.caseMarkers.map(marker => cases.find(data => data.id === marker.caseId)!);
// Replay frames that show each collapse under way: the pump house mid-fall, the caravan's
// canopy coming down on the tipped cart, and the tower going over (recorded frame 1065).
const showFrame: Record<string, number> = { 'pump-house': 180, 'caravan-stop': 180, 'beacon-tower': 350 };
// A case's track URL is relative to the site root, which serves public/.
const recorded = (url: string) => JSON.parse(readFileSync(
  new URL('../../../public/' + url.replace(/^\.\//, '').replace(/#.*$/, ''), import.meta.url), 'utf8',
)) as { breaks: { objectId: string; pieces: { id: string }[] }[] };
// The clue pieces each replay moves. The rest of a case's clues are scenery models.
const replayedClues = (data: (typeof cases)[number]) => {
  const pieces = new Set(recorded(data.storm.trackUrl).breaks.flatMap(group => group.pieces.map(piece => piece.id)));
  return data.clues.map(clue => clue.objectId).filter(id => pieces.has(id));
};

// The state badge is in the game language. The test hook reports the state id.
const state = (page: Page) => page.evaluate(() => window.__salt!.state());
const step = (page: Page, frames: number) => page.evaluate(n => window.__salt!.step(n), frames);
// The debug log keeps the last 200 events. Read and clear it often enough that none are lost.
const drain = (page: Page) => page.evaluate(() => window.__salt!.events.splice(0));
const ids = (events: Awaited<ReturnType<typeof drain>>, type: 'break' | 'impact') =>
  events.flatMap(event => (event.type === 'break' || event.type === 'impact') && event.type === type
    ? [event.payload.objectId] : []);

class Clock {
  private hours = 0;
  constructor(private readonly page: Page) {}
  // Loads run on the browser clock. Between loads only explicit game steps redraw, so that
  // software WebGL does not hold back each action (see tests/e2e/localization/game.spec.ts).
  run() { return this.page.clock.resume(); }
  hold() { return this.page.clock.pauseAt(new Date(startTime.getTime() + ++this.hours * 3_600_000)); }
}

// Each focus change replaces the live region's text. Record every announcement.
function listen() {
  const spoken: string[] = (window as Listening).spoken = [];
  new MutationObserver(records => {
    for (const { target, addedNodes } of records) {
      const region = target instanceof Element ? target : target.parentElement;
      if (!region?.matches('#scene + [aria-live]')) continue;
      if (target.nodeType === Node.TEXT_NODE && target.textContent) spoken.push(target.textContent);
      for (const node of addedNodes) if (node.textContent) spoken.push(node.textContent);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true });
}

function observeScene() {
  window.__THREE_DEVTOOLS__ = new EventTarget();
  window.__THREE_DEVTOOLS__.addEventListener('observe', event => {
    if (!(event instanceof CustomEvent) || !event.detail.isScene) return;
    const scene: Scene = event.detail;
    // Keep the perspective camera that draws the scene. Shadow passes draw it with others.
    let camera: PerspectiveCamera | undefined;
    const drawn = scene.onAfterRender;
    scene.onAfterRender = function (renderer, drawnScene, view, ...rest) {
      if ('isPerspectiveCamera' in view) camera = view as PerspectiveCamera;
      return drawn.call(this, renderer, drawnScene, view, ...rest);
    };
    window.shown = id => {
      const found = scene.getObjectByName(id);
      if (!found) return false;
      for (let node: typeof found | null = found; node; node = node.parent) if (!node.visible) return false;
      return true;
    };
    window.reframed = () => !!camera?.view?.enabled;
    window.screenBox = id => {
      const found = scene.getObjectByName(id);
      const canvas = document.querySelector('canvas')?.getBoundingClientRect();
      if (!found || !camera || !canvas) return null;
      const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
      found.updateWorldMatrix(true, true);
      found.traverse(node => {
        if (!('isMesh' in node)) return;
        const { geometry, matrixWorld } = node as Mesh;
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox!;
        for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) {
          const point = min.clone().set(x, y, z).applyMatrix4(matrixWorld).project(camera!);
          const left = canvas.left + (point.x + 1) / 2 * canvas.width, top = canvas.top + (1 - point.y) / 2 * canvas.height;
          box.left = Math.min(box.left, left); box.right = Math.max(box.right, left);
          box.top = Math.min(box.top, top); box.bottom = Math.max(box.bottom, top);
        }
      });
      return box.left <= box.right ? box : null;
    };
  });
}

/** Each named piece is drawn on screen, clear of the ending caption and its buttons. */
async function inView(page: Page, ids: string[], textSize: number) {
  const caption = (await page.locator('.salt-ending .salt-paper').boundingBox())!;
  const viewport = page.viewportSize()!;
  for (const id of ids) {
    const box = await page.evaluate(id => window.shown(id) ? window.screenBox(id) : null, id);
    const where = `${id} at text size ${textSize}: ${JSON.stringify(box)} against caption ${JSON.stringify(caption)}`;
    expect(box, where).not.toBeNull();
    expect(box!.left >= 0 && box!.top >= 0 && box!.right <= viewport.width && box!.bottom <= viewport.height, where).toBe(true);
    expect(box!.left >= caption.x + caption.width || box!.top >= caption.y + caption.height || box!.bottom <= caption.y, where).toBe(true);
  }
}

async function setTextSize(page: Page, ui: typeof en, size: number) {
  await page.getByRole('slider', { name: ui.textSize }).fill(String(size));
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem('salt.settings') ?? '{}').textSize)).toBe(size);
}

const latinWords = (s: string) => s.match(/[A-Za-z]{3,}/g)?.filter(word =>
  !['Esc', 'Tab', 'Shift', 'Space', 'Enter'].includes(word)) ?? [];

// The #77 audit of tests/e2e/localization: no English in Chinese, and no clipped text.
async function inspect(page: Page, chinese: boolean) {
  await page.evaluate(() => document.fonts.ready);
  const spoken = await page.evaluate(() => Promise.resolve().then(() => (window as Listening).spoken?.splice(0) ?? []));
  if (chinese) expect(spoken.flatMap(latinWords), 'Announcements: ' + spoken.join(' | ')).toEqual([]);
  const issues = await page.evaluate(chinese => {
    const failures = [];
    const words = (s: string) => s.match(/[A-Za-z]{3,}/g)?.filter(word =>
      !['Esc', 'Tab', 'Shift', 'Space', 'Enter'].includes(word)) ?? [];
    for (const el of document.body.querySelectorAll<HTMLElement>('*')) {
      if (chinese) failures.push(...words(el.getAttribute('aria-label') ?? ''));
      if (!el.checkVisibility() || el.matches('script, style, option')) continue;
      if (chinese && el instanceof HTMLSelectElement) {
        for (const option of el.selectedOptions) failures.push(...words(option.text));
      }
      const text = [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('').trim();
      if (chinese) failures.push(...words(text));
      if (el.matches('.salt-token') && chinese && el.getClientRects().length !== 1) failures.push('Split token: ' + text);
      if (!text || !el.clientWidth || el.matches('.sr-only, #scene + [aria-live]')) continue;
      if (el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight) failures.push('Overflow: ' + text);
    }
    if (chinese) failures.push(...words(document.querySelector('#scene + [aria-live]')?.textContent ?? ''));
    return failures;
  }, chinese);
  expect(issues).toEqual([]);
}

async function capture(page: Page, info: TestInfo, name: string) {
  await page.locator('.salt-paper').evaluateAll(panels => panels.forEach(panel => panel.scrollTop = 0));
  // A viewport change clears the canvas, and a paused browser clock draws no new frame.
  await step(page, 0);
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

/** Presses Continue on the title screen, on a first visit or after a reload. */
async function continueGame(page: Page, ui: typeof en) {
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title', null, { timeout: 120_000 });
  await page.evaluate(() => window.__salt!.pauseClock());
  await page.getByRole('button', { name: ui.continue, exact: true }).click();
}

/** Continues a saved game. A later reload finds what the game itself has saved since. */
async function openSaved(page: Page, language: Language, progress: Partial<SaveData>) {
  await page.addInitScript(({ save, language }) => {
    if (!sessionStorage.getItem('seeded')) localStorage.setItem('salt.save', JSON.stringify(save));
    sessionStorage.setItem('seeded', '1');
    Object.defineProperty(navigator, 'languages', { value: [language === 'en' ? 'en-GB' : 'zh-CN'] });
  }, { save: { ...freshSave(), ...progress }, language });
  await page.addInitScript(observeScene);
  await page.addInitScript(listen);
  const clock = new Clock(page);
  const ui = language === 'en' ? en : zh;
  const text: Record<string, string> = language === 'en' ? enContent : zhContent;
  await page.clock.install({ time: startTime });
  await page.goto('/?tier=webgl2', { waitUntil: 'domcontentloaded' });
  await continueGame(page, ui);
  return { clock, ui, text };
}

async function openBeacon(page: Page, language: Language, progress: Partial<SaveData> = {}) {
  const { clock, ui, text } = await openSaved(page, language, {
    currentState: 'hub', casesSolved: ['pump-house', 'caravan-stop'], ...progress,
  });
  await expect(page.getByRole('heading', { name: ui.hub })).toBeVisible();
  await page.getByRole('button', { name: new RegExp(text['beacon.title'] + '.*' + text['hub.open']) }).click();
  // The state label is translated too.
  await beginStorm(page, { storm: page.locator('#state').filter({ hasText: new RegExp(`^${ui.states.storm}$`) }) });
  await clock.hold();
  await drain(page);
  return { clock, ui, text };
}

// The guy rope is cut first, while the storm is still building. The tower and the other
// three guys go only when the gust arrives.
async function watchCollapse(page: Page, info: TestInfo) {
  await step(page, 759);
  expect(ids(await drain(page), 'break')).toEqual([]);
  expect(await page.evaluate(() => window.shown('guySW'))).toBe(true);
  await step(page, 1); // Frame 760, the south-west guy is cut through.
  const cut = (await drain(page)).filter(event => event.type === 'break');
  expect(cut.map(event => event.type === 'break' && [event.payload.objectId, event.payload.kind])).toEqual([['guySW', 'cut']]);
  await step(page, 34);
  expect(ids(await drain(page), 'break')).toEqual([]);
  await step(page, 1); // Frame 795, the unbraced tower frame snaps.
  expect(ids(await drain(page), 'break')).toEqual(['tower-frame']);
  await step(page, 25);
  expect(ids(await drain(page), 'break')).toEqual([]);
  await step(page, 1); // Frame 821, the falling tower tears the three remaining guys out.
  const torn = (await drain(page)).filter(event => event.type === 'break');
  expect(torn.map(event => event.type === 'break' && event.payload.kind)).toEqual(['snap', 'snap', 'snap']);
  expect(torn.map(event => event.type === 'break' && event.payload.objectId).sort()).toEqual(['guyNE', 'guyNW', 'guySE']);
  await step(page, 120);
  expect(ids(await drain(page), 'impact')).not.toEqual([]);
  await step(page, 124); // Frame 1065, as the gust lays the tower down the wind.
  await capture(page, info, 'storm');
  await step(page, 735);
}

async function investigate(page: Page, text: Record<string, string>, ui: typeof en, audit?: () => Promise<void>) {
  await expect.poll(() => state(page)).toBe('investigate');
  await step(page, 0);
  await examineClues(page, puzzle.clues);
  await audit?.();
  await page.locator('[data-action=notebook]').click();
  for (const clue of puzzle.clues) await expect(page.getByText(text[clue.textId], { exact: true })).toBeVisible();
  await audit?.();
  await page.getByRole('button', { name: ui.back, exact: true }).click();
  for (const actor of puzzle.characters) {
    await page.locator(`[data-action="talk-${actor.id}"]`).click();
    for (const [index, line] of puzzle.statements.filter(s => s.characterId === actor.id).entries()) {
      if (index) await page.getByRole('button', { name: ui.nextLine, exact: true }).click();
      await expect(page.getByText(text[line.textId], { exact: true })).toBeVisible();
      await audit?.();
    }
    await page.getByRole('button', { name: ui.back, exact: true }).click();
  }
  await deduce(page, text, ui, audit);
}

async function deduce(page: Page, text: Record<string, string>, ui: typeof en, audit?: () => Promise<void>) {
  await page.locator('[data-action=board]').click();
  await expect(page.getByRole('heading', { name: ui.board })).toBeVisible();
  for (const { statementId, clueId } of puzzle.answer.links) {
    await page.locator(`[data-evidence="${statementId}"]`).click();
    await page.locator(`[data-evidence="${clueId}"]`).click();
  }
  // The keeper's account, a gale that snapped the guys, fits the torn ropes but not the cut one.
  await page.locator('input[value="gale"]').check();
  await page.getByRole('button', { name: ui.submit, exact: true }).click();
  await expect(page.getByRole('status')).toHaveText(text['beacon.feedback.retry']);
  await expect.poll(() => state(page)).toBe('deduce');
  await audit?.();
  await page.locator(`input[value="${puzzle.answer.causeId}"]`).check();
  await page.getByRole('button', { name: ui.submit, exact: true }).click();
  await expect(page.getByRole('heading', { name: ui.result })).toBeVisible();
  await expect(page.getByText(text['beacon.feedback.correct'], { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'deduction:result').map(e => e.payload.correct)))
    .toEqual([false, true]);
}

/** Steps to run at given frames of a replay or once it has ended, or a card to leave before its first break. */
type Visit = { at?: Record<number, () => Promise<void>>; done?: () => Promise<void>; leave?: () => Promise<void> };
const breaksAndStrikes = (events: Awaited<ReturnType<typeof drain>>) =>
  events.filter(event => event.type === 'break' || event.type === 'impact');

/** Watches each replay in the ending and returns how many frames it lasted. */
async function watchEnding(page: Page, clock: Clock, text: Record<string, string>, ui: typeof en,
  visits: Record<string, Visit>) {
  const lengths: Record<string, number> = {};
  const card = page.locator('.salt-ending .salt-paper');
  for (const [index, data] of replayed.entries()) {
    await expect(card).toHaveAttribute('data-card', data.id);
    await expect(card).toHaveAttribute('data-replay', 'playing', { timeout: 90_000 });
    await clock.hold();
    const cause = data.causes.find(entry => entry.id === data.answer.causeId)!;
    await expect(card.locator('.salt-line')).toHaveText(text[cause.textId]);
    await expect(card).toContainText(text[data.title]);
    await expect(card).toContainText(text['ending.' + data.id]);
    await drain(page);
    const last = index === replayed.length - 1;
    const next = page.getByRole('button', { name: last ? ui.credits : ui.nextScene, exact: true });
    const visit = visits[data.id] ?? {};
    if (visit.leave) {
      // Each replay keeps 45 calm frames before its first break.
      await step(page, 40);
      expect(breaksAndStrikes(await drain(page))).toEqual([]);
      await visit.leave();
      if (!last) await clock.run();
      await next.click();
      if (!last) await expect(card).toHaveAttribute('data-card', replayed[index + 1].id);
      // Moving on leaves the unfinished replay to be cleared. None of its breaks or strikes fire.
      expect(breaksAndStrikes(await drain(page))).toEqual([]);
      continue;
    }
    const breaks: string[] = [];
    let frames = 0;
    const marks = Object.keys(visit.at ?? {}).map(Number).sort((a, b) => a - b);
    while (await card.getAttribute('data-replay') === 'playing' && frames < 1200) {
      const mark = marks.find(frame => frame > frames);
      const chunk = mark !== undefined && mark - frames < 60 ? mark - frames : 60;
      await step(page, chunk);
      frames += chunk;
      breaks.push(...ids(await drain(page), 'break'));
      await visit.at?.[frames]?.();
    }
    await expect(card).toHaveAttribute('data-replay', 'done');
    lengths[data.id] = frames;
    // The replay is the case's own recording: every group breaks once, on screen.
    expect(breaks.sort()).toEqual(recorded(data.storm.trackUrl).breaks.map(group => group.objectId).sort());
    // At rest, every clue piece the replay moved lies in view, beside the caption.
    await inView(page, replayedClues(data), 1);
    await visit.done?.();
    if (!last) await clock.run();
    await next.click();
  }
  return lengths;
}

/**
 * Settings over the beacon replay, just after the cut: the replay waits in pause, the save
 * still continues at the ending, and the cut stays in view with the largest text.
 */
async function settingsHoldReplay(page: Page, ui: typeof en) {
  const card = page.locator('.salt-ending .salt-paper');
  const settings = page.locator('.salt-ending [data-action=settings]');
  expect(await page.evaluate(() => window.shown('guySW-tail'))).toBe(true);
  await inView(page, ['guySW-tail'], 1);
  await settings.click();
  await expect(page.getByRole('heading', { name: ui.settings })).toBeVisible();
  expect(await state(page)).toBe('pause');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.save')!).currentState)).toBe('ending');
  // The frame snaps and the other guys tear out within 60 frames of the cut, had the replay run on.
  await step(page, 300);
  expect(breaksAndStrikes(await drain(page))).toEqual([]);
  await expect(card).toHaveAttribute('data-replay', 'playing');
  await setTextSize(page, ui, 2);
  await page.getByRole('button', { name: ui.back, exact: true }).click();
  expect(await state(page)).toBe('ending');
  await expect(settings).toBeFocused();
  await step(page, 0);
  await inView(page, ['guySW-tail'], 2);
}

/** Back to the default text size, through the same Settings panel. */
async function restoreTextSize(page: Page, ui: typeof en) {
  await page.locator('.salt-ending [data-action=settings]').click();
  await setTextSize(page, ui, 1);
  await page.getByRole('button', { name: ui.back, exact: true }).click();
  expect(await state(page)).toBe('ending');
  expect(breaksAndStrikes(await drain(page))).toEqual([]);
}

async function finishAtCredits(page: Page, clock: Clock, text: Record<string, string>, ui: typeof en) {
  await expect.poll(() => state(page)).toBe('credits');
  await expect(page.getByRole('heading', { name: ui.credits })).toBeVisible();
  await expect(page.getByText(text['ending.epilogue'], { exact: true })).toBeVisible();
  await expect(page.getByText(ui.thanks, { exact: true })).toBeVisible();
  await expect(page.getByText(ui.chineseFontCredit, { exact: true })).toBeVisible();
  // The credits roll over the salt works, with Nell home and no beacon wreck left over it.
  await page.waitForFunction(() => window.shown?.('neighbour'), null, { timeout: 90_000 });
  expect(await page.evaluate(() => window.shown('tower-lantern') || window.shown('guySW-tail'))).toBe(false);
  await clock.hold();
}

async function returnToWorks(page: Page, text: Record<string, string>, ui: typeof en) {
  await page.getByRole('button', { name: ui.returnHub, exact: true }).click();
  await expect(page.getByRole('heading', { name: ui.hub })).toBeVisible();
  for (const marker of hub.caseMarkers) {
    await expect(page.getByRole('button', { name: new RegExp(text[marker.titleId] + '.*' + text['hub.solved']) })).toBeEnabled();
  }
  await expect(page.getByText(text['hub.beacon.change'], { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('salt.save')!));
  expect(saved.casesSolved).toEqual(['pump-house', 'caravan-stop', 'beacon-tower']);
  expect(saved.currentState).toBe('hub');
}

test('the player solves the beacon tower from the hub, sees the ending and reaches the credits', async ({ page }, info) => {
  const { clock, ui, text } = await openBeacon(page, 'en');
  await watchCollapse(page, info);
  await expect.poll(() => state(page)).toBe('investigate');
  await capture(page, info, 'investigate');
  await investigate(page, text, ui);
  await capture(page, info, 'result');
  await clock.run();
  await page.locator('[data-action=ending]').click();
  await expect.poll(() => state(page)).toBe('ending');
  const shoot = (id: string) => async () => {
    await inspect(page, false);
    await capture(page, info, 'ending-' + id);
  };
  const lengths = await watchEnding(page, clock, text, ui, {
    'pump-house': { at: { [showFrame['pump-house']]: shoot('pump-house') } },
    'caravan-stop': { at: { [showFrame['caravan-stop']]: shoot('caravan-stop') } },
    'beacon-tower': {
      at: {
        60: () => settingsHoldReplay(page, ui),
        [showFrame['beacon-tower']]: async () => {
          await inView(page, ['guySW-tail', 'guyNW-tail'], 2);
          await capture(page, info, 'ending-beacon-tower-large');
          await restoreTextSize(page, ui);
          await inView(page, ['guySW-tail', 'guyNW-tail'], 1);
          await shoot('beacon-tower')();
        },
      },
    },
  });
  console.info('Replay lengths in frames: ' + JSON.stringify(lengths));
  // Each replay keeps the collapse and cuts the storm's long calm: at most 16 seconds.
  for (const frames of Object.values(lengths)) expect(frames).toBeLessThanOrEqual(960);
  await clock.run();
  await finishAtCredits(page, clock, text, ui);
  await inspect(page, false);
  await capture(page, info, 'credits');
  // Settings opens over the credits and returns to them.
  await page.locator('[data-action=settings]').click();
  await expect(page.getByRole('heading', { name: ui.settings })).toBeVisible();
  await page.getByRole('button', { name: ui.back, exact: true }).click();
  await expect(page.getByText(text['ending.epilogue'], { exact: true })).toBeVisible();
  await expect(page.locator('[data-action=settings]')).toBeFocused();
  await clock.run();
  await returnToWorks(page, text, ui);
});

test('case 3, the ending and the credits read in Chinese without English or clipped text', async ({ page }, info) => {
  const { clock, ui, text } = await openBeacon(page, 'zh-Hans');
  const audit = async (name?: string) => {
    for (const [width, height] of [[1920, 1080], [1280, 720]]) {
      await page.setViewportSize({ width, height });
      await inspect(page, true);
    }
    if (name) await capture(page, info, name);
  };
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-Hans');
  await step(page, 1800);
  await investigate(page, text, ui, audit);
  await audit('result-zh');
  await clock.run();
  await page.locator('[data-action=ending]').click();
  await watchEnding(page, clock, text, ui, {
    // Next before the first break moves on without settling the pump house.
    'pump-house': { leave: () => audit() },
    'caravan-stop': { at: { [showFrame['caravan-stop']]: () => audit() } },
    'beacon-tower': { at: { [showFrame['beacon-tower']]: () => audit('ending-zh') } },
  });
  await clock.run();
  await finishAtCredits(page, clock, text, ui);
  await audit('credits-zh');
  await clock.run();
  await returnToWorks(page, text, ui);
  await audit();
});

const savedState = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('salt.save')!).currentState);

test('a game closed at the final result, in the ending or at the credits continues there', async ({ page }) => {
  // Every clue is found and every witness heard, so the board opens ready for the deduction.
  const { clock, ui, text } = await openBeacon(page, 'en', {
    cluesFound: { 'beacon-tower': puzzle.clues.map(clue => clue.id) },
    statementsHeard: { 'beacon-tower': puzzle.statements.map(statement => statement.id) },
  });
  await step(page, 1800);
  await deduce(page, text, ui);
  const card = page.locator('.salt-ending .salt-paper');
  const reopen = async () => {
    await clock.run();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await continueGame(page, ui);
  };

  // Close on the result, before Continue leads into the ending.
  expect(await state(page)).toBe('caseResult');
  await expect(page.locator('[data-action=ending]')).toBeVisible();
  await reopen();
  await expect.poll(() => state(page)).toBe('ending');
  await expect(card).toHaveAttribute('data-card', replayed[0].id);
  await expect(card).toHaveAttribute('data-replay', 'playing', { timeout: 90_000 });
  // The beacon stays solved, and no case opened on the way.
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.save')!).casesSolved)).toContain('beacon-tower');
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'case:start'))).toEqual([]);

  // Close part of the way through the ending, then behind Settings.
  await page.getByRole('button', { name: ui.nextScene, exact: true }).click();
  await expect(card).toHaveAttribute('data-card', replayed[1].id);
  await page.locator('.salt-ending [data-action=settings]').click();
  expect(await state(page)).toBe('pause');
  expect(await savedState(page)).toBe('ending');
  await reopen();
  await expect.poll(() => state(page)).toBe('ending');
  for (const { id } of replayed) {
    await expect(card).toHaveAttribute('data-card', id);
    await expect(card).toHaveAttribute('data-replay', 'playing', { timeout: 90_000 });
    await card.locator('.salt-primary').click();
  }

  await expect.poll(() => state(page)).toBe('credits');
  expect(await savedState(page)).toBe('credits');
  await reopen();
  await finishAtCredits(page, clock, text, ui);
  await clock.run();
  await returnToWorks(page, text, ui);
  await reopen();
  await expect(page.getByRole('heading', { name: ui.hub })).toBeVisible();
  expect(await state(page)).toBe('hub');
});

test('the evidence and the whole explanation stay in reach in narrower windows and at the largest text', async ({ page }, info) => {
  const windows = [[1024, 768], [390, 844], [768, 1024], [900, 900]] as const;
  await page.setViewportSize({ width: 900, height: 900 });
  const { clock, ui, text } = await openSaved(page, 'en', {
    currentState: 'ending', casesSolved: ['pump-house', 'caravan-stop', 'beacon-tower'],
  });
  const card = page.locator('.salt-ending .salt-paper');
  const explanation = page.getByRole('region', { name: /./ }).and(page.locator('.salt-ending-card'));
  const scrolled = () => explanation.evaluate(el => el.scrollTop);
  const settle = (ids: string[], size: number) => expect(async () => {
    await step(page, 0);
    await inView(page, ids, size);
  }).toPass({ timeout: 15_000 });

  const resize = (data: (typeof cases)[number]) => async () => {
    for (const size of [1, 2]) {
      await page.locator('.salt-ending [data-action=settings]').click();
      await setTextSize(page, ui, size);
      await page.getByRole('button', { name: ui.back, exact: true }).click();
      // The last window is 900 × 900, where the next replay then plays at the largest text.
      for (const [width, height] of windows) {
        await page.setViewportSize({ width, height });
        await settle(replayedClues(data), size);
        await inspect(page, false);
        if (data === puzzle) await capture(page, info, `ending-${width}x${height}-${size * 100}`);
      }
    }
    // Read the large text to its end with the keyboard: Settings, Next, then the explanation.
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Shift+Tab');
    await expect(explanation).toBeFocused();
    expect(await explanation.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    await page.keyboard.press('End');
    await expect.poll(() => explanation.evaluate(el => el.scrollHeight - el.clientHeight - el.scrollTop)).toBeLessThan(2);
    expect(await scrolled()).toBeGreaterThan(0);
  };
  // Each explanation starts at its title, however far down the last one was read.
  const startsAtTitle = async () => {
    expect(await scrolled()).toBe(0);
    const [region, title] = [(await explanation.boundingBox())!, (await card.locator('.salt-ending-place').boundingBox())!];
    expect(title.y).toBeGreaterThanOrEqual(region.y);
    expect(title.y + title.height).toBeLessThanOrEqual(region.y + region.height);
  };
  const cut = async () => {
    expect(await page.evaluate(() => window.reframed())).toBe(true);
    await inView(page, ['guySW-tail'], 2);
  };
  await watchEnding(page, clock, text, ui, {
    'pump-house': { done: resize(case1) },
    'caravan-stop': { at: { 1: startsAtTitle }, done: resize(case2) },
    'beacon-tower': { at: { 1: startsAtTitle, 60: cut, 120: cut, [showFrame['beacon-tower']]: cut }, done: resize(puzzle) },
  });
  // The credits show the salt works in its own view again.
  await clock.run();
  await finishAtCredits(page, clock, text, ui);
  await step(page, 0);
  expect(await page.evaluate(() => window.reframed())).toBe(false);
});
