import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { z } from 'zod';
import rawCase from '../../../content/cases/case1.json' with { type: 'json' };
import rawScene from '../../../content/dioramas/pump-house.json' with { type: 'json' };
import rawStrings from '../../../content/strings/en.json' with { type: 'json' };
import { authoredCaseSchema } from '../../../src/case/lib/data';
import { solveCase } from '../../../src/case/solver';
import { freshSave } from '../../../src/core/save';
import { collapseTrackSchema } from '../../../src/physics/track';
import { dioramaSchema } from '../../../src/scene/manifest';

const data = authoredCaseSchema.parse(rawCase);
const text = z.record(z.string(), z.string().min(1)).parse(rawStrings);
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
  const clueModels = data.clues.map(clue => scene.models.find(model => model.id === clue.objectId));
  const fromShards = execFileSync(process.execPath, ['content/dioramas/build-pump-clues.mjs'], { encoding: 'utf8' });
  expect(clueModels, 'Clue models must match the shipped fracture mesh').toEqual(JSON.parse(fromShards));
  for (const actor of data.characters) {
    expect(scene.models.find(model => model.id === actor.id)).toMatchObject({ url: actor.figure.modelUrl, clickable: true });
  }
  console.info(`solveCase(${data.id}) = ${JSON.stringify(diagnostics)}; unique cause = ${data.answer.causeId}`);
});

async function capture(page: Page, info: TestInfo, name: string) {
  const path = info.outputPath(name + '.png');
  await page.screenshot({ path });
  await info.attach(name, { path, contentType: 'image/png' });
}

async function startCase(page: Page, action: 'Start' | 'Continue', pictures?: TestInfo) {
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto('/?tier=webgl2');
  await page.waitForFunction(() => window.__salt?.ready() && window.__salt.state() === 'title');
  await page.evaluate(() => window.__salt!.pauseClock());
  await button(page, action).click();
  if (action === 'Start') await page.getByRole('button', { name: /^The pump house/ }).click();
  // A cold start fetches the diorama, decodes its meshes and prepares Rapier and the track.
  const storm = page.locator('#state').filter({ hasText: /^storm$/ });
  const outcome = storm.or(page.getByRole('alert')).first();
  await outcome.waitFor({ state: 'visible', timeout: 90_000 });
  expect(await outcome.innerText(), 'Case load').toBe('storm');
  // The game clock is paused, but the browser still draws the diorama on every animation frame.
  // Once assets are ready, let only explicit game steps redraw it during the investigation.
  await page.clock.pauseAt(new Date('2026-01-01T01:00:00Z'));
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
  async function examine(id: string, x: number, y: number) {
    await canvas.click({ position: { x, y } });
    const found = await page.evaluate(() => window.__salt!.events.filter(e => e.type === 'clue:found').at(-1));
    expect(found?.payload.clueId, `Click at (${x}, ${y})`).toBe(id);
  }
  await examine('beam-drift', 568, 420);
  await examine('splinters', 698, 401);
  await examine('salt-line', 732, 538);
  await examine('plate-seat', 712, 563);
  // The debris hides the bolt in the opening view. Look along the apron from the east.
  await page.mouse.move(630, 230);
  await page.mouse.down();
  await page.mouse.move(480, 146.67, { steps: 4 });
  await page.mouse.up();
  await page.evaluate(() => window.__salt!.step(120));
  await examine('bolt-core', 520, 480);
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
