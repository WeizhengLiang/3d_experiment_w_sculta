import { existsSync, readFileSync } from 'node:fs';
import { expect, test, type Page, type Request, type TestInfo } from '@playwright/test';
import { z } from 'zod';
import rawCase from '../../../content/cases/case1.json' with { type: 'json' };
import rawScene from '../../../content/dioramas/pump-house.json' with { type: 'json' };
import rawStrings from '../../../content/strings/en.json' with { type: 'json' };
import { authoredCaseSchema } from '../../../src/case/lib/data';
import { solveCase } from '../../../src/case/solver';
import { freshSave } from '../../../src/core/save';
import { collapseTrackSchema } from '../../../src/physics/track';
import { dioramaSchema } from '../../../src/scene/manifest';
import { beginStorm } from '../hub/begin';
import { materials, observeView, projectedPiece } from './scene-probe';

const data = authoredCaseSchema.parse(rawCase);
const text = z.record(z.string(), z.string().min(1)).parse(rawStrings);
const names: Record<string, string> = {
  'mainBeam-01': 'Broken beam end', 'mainBeam-02': 'Beam section', 'boltPlate-01': 'Iron plate',
  'boltPlate-02': 'Plate fragment', 'keeperBolt-03': 'Bolt fragment',
  ...Object.fromEntries(data.characters.map(actor => [actor.id, text[actor.nameId]])),
};
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });

test('five recorded clues give one fair answer', () => {
  const diagnostics = solveCase(data, text);
  expect(diagnostics).toEqual([]);
  expect(data.answer.causeId).toBe('rusted-bolt');
  expect(data.clues).toHaveLength(5);
  expect(data.characters).toHaveLength(2);
  expect(data.causes.length).toBeGreaterThanOrEqual(3);
  expect(data.storm.windDir).toEqual([1, 0, 0]);
  expect(data.storm.trackUrl).toBe('./assets/tracks/case1.json');

  const track = collapseTrackSchema.parse(JSON.parse(readFileSync('public/assets/tracks/case1.json', 'utf8')));
  expect(data.storm.durationS * track.fps).toBe(track.frameCount);
  const pieceIds = new Set(track.breaks.flatMap(group => group.pieces.map(piece => piece.id)));
  expect(new Set(data.clues.map(clue => clue.objectId)).size).toBe(5);
  for (const clue of data.clues) expect(pieceIds.has(clue.objectId), clue.objectId).toBe(true);
  const scene = dioramaSchema.parse(rawScene);
  expect(scene.id).toBe(data.dioramaId);
  expect(scene.models.find(model => model.id === 'pump-house')).toMatchObject({
    at: [0, 0, 0], rotDeg: [0, 0, 0], breakable: { piecesUrl: './assets/pieces/pump-house.glb' },
  });
  const pieces = scene.models.find(model => model.breakable)?.breakable?.clickablePieces;
  expect(Object.keys(pieces ?? {}).sort()).toEqual(data.clues.map(clue => clue.objectId).sort());
  expect(scene.models.some(model => model.url.startsWith('data:'))).toBe(false);
  expect(existsSync('content/dioramas/build-pump-clues.mjs')).toBe(false);
  for (const actor of data.characters) {
    expect(scene.models.find(model => model.id === actor.id)).toMatchObject({
      url: actor.figure.modelUrl, clickable: true, nameId: actor.nameId,
    });
  }
  console.info(`solveCase(${data.id}) = ${JSON.stringify(diagnostics)}; unique cause = ${data.answer.causeId}`);
});

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function openStorm(page: Page, action: 'Start' | 'Continue', hubPreload?: Promise<Request>) {
  await observeView(page);
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title');
  await page.evaluate(() => window.__salt!.pauseClock());
  await button(page, action).click();
  if (action === 'Start') {
    await hubPreload;
    await page.getByRole('button', { name: /^The pump house/ }).click();
    await beginStorm(page);
  }
  // Continue loads the case here, then goes straight to the storm.
  const storm = page.locator('#state').filter({ hasText: /^storm$/ });
  const outcome = storm.or(page.getByRole('alert')).first();
  await outcome.waitFor({ state: 'visible', timeout: 90_000 });
  expect(await outcome.innerText(), 'Case load').toBe('storm');
  // The game clock is paused, but the browser still draws the diorama on every animation frame.
  // Once assets are ready, let only explicit game steps redraw it during the investigation.
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
}

async function startCase(page: Page, action: 'Start' | 'Continue', pictures?: TestInfo) {
  await openStorm(page, action);
  await page.evaluate(() => window.__salt!.step(850));
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'break').map(e => e.payload.objectId)))
    .toEqual(expect.arrayContaining(['keeperBolt', 'boltPlate', 'mainBeam']));
  if (pictures) await capture(page, pictures, 'storm');
  await page.evaluate(() => window.__salt!.step(950));
  await expect(page.locator('#state')).toHaveText('investigate');
  await expect(button(page, 'Explore scene')).toBeVisible();
  await page.evaluate(() => window.__salt!.step(0));
  if (pictures) await capture(page, pictures, 'investigate');
}

async function examineWithPointer(page: Page) {
  const canvas = page.locator('#scene');
  const live = page.locator('#scene + [aria-live]');
  for (const clue of data.clues) {
    const centre = await projectedPiece(page, clue.objectId);
    // The plate can cover the bolt's centre. Approach its projection from each side.
    const offsets = [[0, 0], ...[8, 16, 24].flatMap(r => [[0, -r], [r, 0], [0, r], [-r, 0]])];
    for (const [dx, dy] of offsets) {
      const position = { x: centre.x + dx, y: centre.y + dy };
      await canvas.hover({ position });
      if (await live.textContent() === names[clue.objectId]) {
        await canvas.click({ position });
        break;
      }
    }
    const found = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'clue:found').at(-1));
    expect(found?.payload.clueId, 'Pointer on ' + clue.objectId).toBe(clue.id);
  }
}

async function examineWithKeyboard(page: Page) {
  const { clues } = data;
  const pieces = new Set(clues.map(clue => clue.objectId));
  const canvas = page.locator('#scene');
  const visited = new Set<string>();
  // Browser focus on entry can start the scene's tab order at either end.
  for (const key of ['Tab', 'Shift+Tab']) {
    await button(page, 'Explore scene').click();
    await expect(canvas).toBeFocused();
    const sweep = new Set<string>();
    while (await canvas.evaluate(el => el === document.activeElement)) {
      const id = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'pick:hover').at(-1)?.payload.objectId);
      if (!id || sweep.has(id)) break;
      sweep.add(id);
      visited.add(id);
      if (pieces.delete(id)) await page.keyboard.press('Enter');
      if (!pieces.size) break;
      await page.keyboard.press(key);
    }
    if (!pieces.size) break;
  }
  const found = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'clue:found').map(e => e.payload.clueId));
  expect(found.sort(), 'Scene items reached: ' + [...visited].join(', ')).toEqual(clues.map(clue => clue.id).sort());
}

async function finishCase(page: Page, retry: boolean) {
  const { characters, clues, statements } = data;
  for (const actor of characters) {
    await button(page, 'Talk to ' + text[actor.nameId]).click();
    const lines = statements.filter(line => line.characterId === actor.id);
    for (const [index, line] of lines.entries()) {
      if (index > 0) await button(page, 'Next statement').click();
      await expect(page.getByText(text[line.textId], { exact: true })).toBeVisible();
    }
    await button(page, 'Back').click();
  }
  const heard = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'statement:heard').map(e => e.payload.statementId));
  expect(heard.sort()).toEqual(statements.map(line => line.id).sort());
  await button(page, 'Notebook').click();
  for (const clue of clues) await expect(page.getByText(text[clue.textId], { exact: true })).toBeVisible();
  await button(page, 'Back').click();

  await button(page, 'Deduction board').click();
  // A player can disprove each account directly from a different observation in the wreck.
  for (const [statement, clue] of [['westward', 'beam-drift'], ['sawn', 'splinters'], ['roof-first', 'salt-line']]) {
    await page.locator(`button[data-evidence="${statement}"]`).click();
    await page.locator(`button[data-evidence="${clue}"]`).click();
  }
  if (retry) {
    await page.getByRole('radio', { name: text['pump.cause.saw'] }).check();
    await button(page, 'Submit deduction').click();
    await expect(page.getByRole('status')).toHaveText(text['pump.feedback.retry']);
    await expect(page.locator('#state')).toHaveText('deduce');
  }
  await page.getByRole('radio', { name: text['pump.cause.bolt'] }).check();
  await button(page, 'Submit deduction').click();
  await expect(page.getByRole('heading', { name: 'Case result' })).toBeVisible();
  await page.evaluate(() => window.__salt!.step(0));
  await expect(page.getByText(text['pump.feedback.correct'], { exact: true })).toContainText(/\bsolved\b/i);
  expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'deduction:result').map(e => e.payload.correct)))
    .toEqual(retry ? [false, true] : [true]);
}

test('the intro says what to watch while the track loads, and the storm waits for Begin', async ({ page }, info) => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/assets/tracks/case1.json', async route => { await gate; await route.continue(); });
  try {
    await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
    await page.goto('/?tier=webgl2');
    await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title');
    await page.evaluate(() => window.__salt!.pauseClock());
    await button(page, 'Start').click();
    await page.getByRole('button', { name: /^The pump house/ }).click();
    const heading = page.getByRole('heading', { level: 1 });
    const intro = page.getByText(text['pump.intro'], { exact: true });
    await expect(heading).toHaveText('The pump house');
    await expect(intro).toContainText('Watch the joint above the wheel.');
    await expect(page.getByText('The scene is loading…', { exact: true })).toBeVisible();
    await expect(button(page, 'Begin')).toHaveCount(0);
    await expect(page.locator('#state')).toHaveText('caseIntro');
    await capture(page, info, 'intro-loading');
    release();
    await expect(button(page, 'Begin')).toBeFocused({ timeout: 90_000 });
    await expect(page.getByText('The scene is loading…', { exact: true })).toHaveCount(0);
    await expect(page.locator('.salt-loading')).toBeHidden();
    // Longer than the whole storm. It does not start while the player reads.
    await page.evaluate(() => window.__salt!.step(1800));
    await expect(page.locator('#state')).toHaveText('caseIntro');
    expect(await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'storm:phase' || e.type === 'break'))).toEqual([]);
    await expect(heading).toHaveText('The pump house');
    await expect(intro).toBeVisible();
    await capture(page, info, 'intro-ready');
    await page.keyboard.press('Enter');
    await expect(page.locator('#state')).toHaveText('storm');
  } finally {
    release();
  }
});

for (const retry of [false, true]) {
  test(retry ? 'a wrong submission gives feedback, then the player solves the case' : 'a new player solves the pump house from Start', async ({ page }, info) => {
    await startCase(page, 'Start', retry ? undefined : info);
    if (retry) await examineWithKeyboard(page);
    else await examineWithPointer(page);
    await finishCase(page, retry);
    if (!retry) await capture(page, info, 'result');
  });
}

test('a returning player with all five clues can hear both witnesses, retry and solve', async ({ page }, info) => {
  const save = freshSave();
  save.currentState = 'investigate';
  save.cluesFound[data.id] = data.clues.map(clue => clue.id);
  await page.addInitScript(save => localStorage.setItem('salt.save', JSON.stringify(save)), save);
  await startCase(page, 'Continue');
  await finishCase(page, true);
  await capture(page, info, 'result-from-saved-notebook');
});

test('the storm exposes only drawn objects to Tab and loads the fracture GLB once', async ({ page }) => {
  const isPiecesGLB = (request: Request) => new URL(request.url()).pathname.endsWith('/assets/pieces/pump-house.glb');
  const requests: string[] = [];
  page.on('request', request => {
    if (isPiecesGLB(request)) requests.push(request.url());
  });
  // Finish the hub download before opening the case to exercise reuse across both screens.
  const hubPreload = page.waitForEvent('requestfinished', isPiecesGLB);
  await openStorm(page, 'Start', hubPreload);
  const canvas = page.locator('#scene');
  const live = page.locator('#scene + [aria-live]');
  async function tabNames() {
    // Start each forward sweep from the canvas with no previous toolbar control.
    await canvas.evaluate(el => {
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      el.focus();
    });
    await expect(canvas).toBeFocused();
    const spoken: string[] = [];
    while (await canvas.evaluate(el => el === document.activeElement)) {
      spoken.push(await live.innerText());
      expect(spoken.length).toBeLessThan(10);
      await page.keyboard.press('Tab');
    }
    return spoken.sort();
  }
  const witnesses = data.characters.map(actor => text[actor.nameId]);
  await page.evaluate(() => window.__salt!.step(819));
  expect.soft(await tabNames()).toEqual([...witnesses].sort());
  await page.evaluate(() => window.__salt!.step(1));
  expect.soft(await tabNames()).toEqual([...witnesses, 'Bolt fragment', 'Iron plate', 'Plate fragment'].sort());
  await page.evaluate(() => window.__salt!.step(23));
  expect.soft(await tabNames()).toEqual(Object.values(names).sort());
  expect(requests).toHaveLength(1);
});

test('the plate and bolt keep their materials beside their siblings at frame 820', async ({ page }, info) => {
  await openStorm(page, 'Start');
  await page.evaluate(() => window.__salt!.step(819));
  const intact = await materials(page, ['boltPlate', 'keeperBolt']);
  await page.evaluate(() => window.__salt!.step(1));
  for (const [member, ids] of Object.entries({
    boltPlate: ['boltPlate-01', 'boltPlate-02'],
    keeperBolt: ['keeperBolt-01', 'keeperBolt-02', 'keeperBolt-03'],
  })) {
    expect(intact[member]).toHaveLength(1);
    const palettes = await materials(page, ids);
    for (const id of ids) {
      expect(palettes[id], id).toContainEqual(intact[member][0]);
      expect(palettes[id].some(face => face.luminance < intact[member][0].luminance), id).toBe(true);
      expect(palettes[id], id).toEqual(palettes[ids[0]]);
    }
  }

  const centre = await projectedPiece(page, 'boltPlate-02');
  await page.evaluate(({ x, y }) => {
    const { camera } = window.pumpView;
    const canvas = document.querySelector('canvas')!;
    // Render a close crop of the paused frame at full resolution.
    camera.setViewOffset(canvas.clientWidth, canvas.clientHeight, x - 48, y - 27, 96, 54);
    window.__salt!.step(0);
  }, centre);
  await capture(page, info, 'fasteners-break-820');
  await page.evaluate(() => {
    // Freeze the same frame and expose the joint underneath its two impact dust bursts.
    for (const burst of window.pumpView.scene.getObjectsByProperty('name', 'Impact dust')) burst.visible = false;
    window.__salt!.step(0);
  });
  await capture(page, info, 'fasteners-break-820-materials');
});

test('the beam keeps its exterior at frame 843 and both clues match the third shard', async ({ page }, info) => {
  await openStorm(page, 'Start');
  await page.evaluate(() => window.__salt!.step(842));
  const intact = (await materials(page, ['mainBeam'])).mainBeam;
  expect(intact).toHaveLength(1);
  await page.evaluate(() => window.__salt!.step(1));
  await capture(page, info, 'beam-break-843');
  const ids = ['mainBeam-01', 'mainBeam-02', 'mainBeam-03'];
  const palettes = await materials(page, ids);
  for (const id of ids) {
    const palette = palettes[id];
    expect.soft(palette, id).toContainEqual(intact[0]);
    expect.soft(palette.some(face => face.luminance < intact[0].luminance), id).toBe(true);
  }
  expect.soft(palettes['mainBeam-01']).toEqual(palettes['mainBeam-03']);
  expect.soft(palettes['mainBeam-02']).toEqual(palettes['mainBeam-03']);
});

test('default investigation pointer targets and spoken names on a four-pixel grid', async ({ page }, info) => {
  await startCase(page, 'Start');
  const table = await page.evaluate(ids => {
    const canvas = document.querySelector('canvas')!;
    const live = document.querySelector('#scene + [aria-live]')!;
    const rows = Object.fromEntries(ids.map(id => [id, { area: 0, name: '' }]));
    const events = window.__salt!.events;
    for (let y = 0; y < canvas.clientHeight; y += 4) {
      for (let x = 0; x < canvas.clientWidth; x += 4) {
        if (document.elementFromPoint(x, y) !== canvas) continue;
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: x, clientY: y, isPrimary: true }));
        const id = events.filter(e => e.type === 'pick:hover').at(-1)?.payload.objectId;
        if (!id) continue;
        rows[id].area += 16;
        rows[id].name = live.textContent ?? '';
      }
    }
    return rows;
  }, Object.keys(names));
  console.info(JSON.stringify(table));
  await info.attach('Hover areas and live region', { body: JSON.stringify(table, null, 2), contentType: 'application/json' });
  for (const [id, row] of Object.entries(table)) {
    expect.soft(row.name, id).toBe(names[id]);
    expect.soft(row.area, id).toBeGreaterThanOrEqual(900);
  }
});

test('projected pointer picks follow a resized investigation view', async ({ page }) => {
  await startCase(page, 'Start');
  await page.setViewportSize({ width: 1024, height: 768 });
  await page.evaluate(() => window.__salt!.step(0));
  await examineWithPointer(page);
});
