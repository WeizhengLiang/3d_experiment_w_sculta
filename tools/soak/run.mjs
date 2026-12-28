import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import caseOne from '../../content/cases/case1.json' with { type: 'json' };
import strings from '../../content/strings/en.json' with { type: 'json' };
import { launchOptions } from '../../tests/e2e/smoke/chromium.ts';
import { startPreview } from './preview.mjs';

const { values } = parseArgs({ options: {
  minutes: { type: 'string', default: '30' },
  output: { type: 'string', default: 'tools/soak/report.json' },
} });
const minutes = Number(values.minutes);
assert.ok(Number.isFinite(minutes) && minutes > 0, '--minutes must be a positive number');

// Every browser operation has a Node-side deadline. A page that stops answering
// fails the run at a named checkpoint, and the runner still writes its report.
const operationMs = 60_000;
class DeadlineExpired extends Error {}
function within(name, operation, ms) {
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new DeadlineExpired(`${name} did not finish within ${ms / 1000} s`)), ms);
  });
  return Promise.race([operation(), expired]).finally(() => clearTimeout(timer));
}
let checkpoint = 'preview';
function step(name, operation, ms = operationMs) {
  checkpoint = name;
  return within(name, operation, ms);
}

const button = (page, name) => page.getByRole('button', { name, exact: true });
const pumpHouse = page => page.getByRole('button', { name: /^The pump house/ });

// The hub shows its markers while loadHub() is pending and keeps them when the load
// fails. Wait for its loading status to clear, then check that nothing failed.
async function waitForHub(page) {
  await step('salt works', () => pumpHouse(page).waitFor());
  await step('salt works loaded', () => page.getByText(strings['hub.loading'], { exact: true })
    .waitFor({ state: 'hidden', timeout: 90_000 }), 120_000);
  const alerts = await step('salt works alerts', () => page.getByRole('alert').allTextContents());
  if (alerts.length) throw new Error(`The salt works shows an alert: ${alerts.join(' | ')}`);
}

async function playCase(page, first) {
  // Start opens the salt works (#65); the pump-house marker opens case 1 when open or solved.
  if (first) {
    await step('start', () => button(page, 'Start').click());
    await waitForHub(page);
  }
  // Forget case 1's clues so every cycle finds them all again by keyboard.
  await step('forget case 1 clues', () => page.evaluate(caseId => {
    const save = JSON.parse(localStorage.getItem('salt.save') ?? 'null');
    if (!save?.cluesFound?.[caseId]) return;
    delete save.cluesFound[caseId];
    localStorage.setItem('salt.save', JSON.stringify(save));
  }, caseOne.id));
  await step('open case 1', () => pumpHouse(page).click());
  // The intro holds the storm until the player presses Begin (#63). Both waits start together,
  // so one time limit still covers the load and the storm.
  // Release builds have no state label (#64): the storm toolbar holds only Pause.
  await step('storm', () => Promise.all([
    button(page, 'Begin').click({ timeout: 90_000 }),
    page.getByRole('navigation', { name: 'Investigation' })
      .filter({ has: button(page, 'Pause') }).filter({ hasNot: button(page, 'Explore scene') })
      .waitFor({ timeout: 90_000 }),
  ]), 120_000);
  await step('investigation', () => button(page, 'Explore scene').waitFor({ timeout: 180_000 }), 210_000);
  await step('pause', () => button(page, 'Pause').click());
  await step('resume', () => button(page, 'Resume').click());
  assert.deepEqual(await step('clues before the sweep', () => foundClues(page)), [],
    'Clues found before the keyboard sweep');
  const cluesFound = await examineClues(page);
  for (const { id } of caseOne.characters) {
    await step(`talk to ${id}`, () => page.locator(`button[data-action="talk-${id}"]`).click());
    const lines = caseOne.statements.filter(line => line.characterId === id);
    for (let i = 1; i < lines.length; i++) {
      await step(`statement ${i + 1} of ${id}`, () => button(page, 'Next statement').click());
    }
    await step(`leave ${id}`, () => button(page, 'Back').click());
  }
  await step('notebook', () => button(page, 'Notebook').click());
  await step('close the notebook', () => button(page, 'Back').click());
  await step('deduction board', () => button(page, 'Deduction board').click());
  for (const { statementId, clueId } of caseOne.answer.links) {
    for (const id of [statementId, clueId]) {
      await step(`link ${id}`, () => page.locator(`button[data-evidence="${id}"]`).click());
    }
  }
  await step('choose the cause', () => page.locator(`input[value="${caseOne.answer.causeId}"]`).check());
  await step('submit deduction', () => button(page, 'Submit deduction').click());
  await step('return to salt works', () => button(page, 'Return to salt works').click());
  await step('salt works', () => pumpHouse(page).waitFor());
  return { cluesFound };
}

// Release builds have no test hook, so read the scene's live region. Tab through
// the canvas both ways and press Enter on every object except the villagers; the
// recorded collapse decides where each piece lands (#71), so no pixel positions.
const villagers = new Set(caseOne.characters.flatMap(c => [strings[c.nameId], c.id.replace(/[-_]+/g, ' ')]));
const foundClues = page => page.evaluate(caseId =>
  JSON.parse(localStorage.getItem('salt.save') ?? '{}').cluesFound?.[caseId] ?? [], caseOne.id);
async function examineClues(page) {
  const canvas = page.locator('#scene');
  const live = page.locator('#scene + [aria-live]');
  sweep: for (const key of ['Tab', 'Shift+Tab']) {
    await step('explore scene', () => button(page, 'Explore scene').click());
    const seen = new Set();
    while (await step('scene focus', () => canvas.evaluate(el => el === document.activeElement))) {
      const name = (await step('focused object', () => live.textContent()))?.trim();
      if (!name || seen.has(name)) break;
      seen.add(name);
      if (!villagers.has(name)) await step(`examine ${name}`, () => page.keyboard.press('Enter'));
      if ((await step('clues found', () => foundClues(page))).length === caseOne.clues.length) break sweep;
      await step(`${key} from ${name}`, () => page.keyboard.press(key));
    }
  }
  const found = await step('clues found', () => foundClues(page));
  assert.deepEqual(found.toSorted(), caseOne.clues.map(clue => clue.id).toSorted(), 'Clues found by keyboard');
  return found.length;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const report = {
  startedAt: new Date().toISOString(), targetMinutes: minutes, passed: false,
  // The preview is built from the working tree, so a dirty tree is not the named commit.
  commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '',
  memoryMetric: 'Chromium CDP Runtime.getHeapUsage usedSize + backingStorageSize, after GC at the loaded hub',
  memoryLimitBytes: 50_000_000,
  errors: [], samples: [],
};
const fail = (source, message) => {
  report.errors.push({ time: new Date().toISOString(), source, message });
  console.error(source, message);
};
// Page events after the run ends come from the shutdown, not from play.
let playing = true;
const pageFault = (source, message) => { if (playing) fail(source, message); };

let server, browser;
try {
  server = await startPreview();
  // Playwright's own launch deadline ends the browser process it started. The runner's
  // deadline comes later, so no launch is left running that could still succeed.
  browser = await step('launch', () => chromium.launch({ ...launchOptions, timeout: operationMs }),
    operationMs + 15_000);
  report.browser = browser.version();
  report.viewport = { width: 1280, height: 720 };
  report.deviceScaleFactor = 0.5;
  const page = await step('new page', () => browser.newPage({
    viewport: report.viewport, deviceScaleFactor: report.deviceScaleFactor, reducedMotion: 'reduce',
  }));
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => pageFault('pageerror', error.message));
  page.on('crash', () => pageFault('crash', 'Chromium renderer crashed'));
  page.on('console', msg => { if (msg.type() === 'error') pageFault('console', msg.text()); });
  page.on('requestfailed', req => pageFault('request', req.url() + ' ' + req.failure()?.errorText));
  page.on('response', res => { if (res.status() >= 400) pageFault('http', res.status() + ' ' + res.url()); });
  await step('frame timer', () => page.addInitScript(() => {
    let previous;
    let frames = [];
    function tick(now) {
      if (previous !== undefined) frames.push(now - previous);
      previous = now;
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    window.takeSoakFrames = () => {
      const sample = frames.sort((a, b) => a - b);
      frames = [];
      return {
        count: sample.length, meanMs: sample.reduce((sum, ms) => sum + ms, 0) / sample.length,
        p95Ms: sample[Math.ceil(0.95 * sample.length) - 1], maxMs: sample.at(-1),
      };
    };
    window.addEventListener('webglcontextlost', () => console.error('WebGL context lost'), true);
  }));
  await step('open the game', () => page.goto(server.url + '?tier=webgl2'));
  await step('title', () => page.getByRole('heading', { name: 'After the Salt Storm' }).waitFor());
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) pageFault('navigation', 'Unexpected game reload'); });
  const backend = await step('backend', () => page.locator('#scene').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { version: gl.getParameter(gl.VERSION), renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) };
  }));
  assert.ok(backend, 'Expected a live WebGL 2 context');
  report.tier = 'webgl2';
  report.backend = backend;
  report.buildId = (await step('build id', () => page.locator('#build').innerText())).replace(/^build /, '');
  const cdp = await step('devtools session', () => page.context().newCDPSession(page));
  async function sample() {
    // Sample only a hub that finished loading, the same checkpoint every cycle.
    await waitForHub(page);
    await step('collect garbage', () => cdp.send('HeapProfiler.collectGarbage'));
    const { usedSize, backingStorageSize } = await step('heap usage', () => cdp.send('Runtime.getHeapUsage'));
    const frameTime = await step('frame times', () => page.evaluate(() => window.takeSoakFrames()));
    assert.ok(frameTime.count > 0 && Number.isFinite(frameTime.maxMs), 'Missing frame samples');
    const memoryBytes = usedSize + backingStorageSize;
    assert.ok(Number.isFinite(memoryBytes), 'Missing heap measurement');
    return { memoryBytes, frameTime };
  }

  // Load the case assets and solve the case once. Compare subsequent retained
  // memory at the same checkpoint in the same page, with its real animation clock.
  const warmup = await playCase(page, true);
  report.warmup = { ...warmup, ...await sample() };
  const started = performance.now();
  console.info('Warm-up case complete');
  while (performance.now() - started < minutes * 60_000 && !report.errors.length) {
    const played = await playCase(page, false);
    const metrics = await sample();
    const elapsedSeconds = (performance.now() - started) / 1000;
    const cycle = report.samples.length + 1;
    report.samples.push({ cycle, elapsedSeconds, ...played, ...metrics });
    console.info(`Cycle ${cycle}, ${elapsedSeconds.toFixed(1)} s, ${played.cluesFound} clues, ${(metrics.memoryBytes / 1e6).toFixed(1)} MB`);
  }
  report.elapsedSeconds = (performance.now() - started) / 1000;
  const memory = [report.warmup.memoryBytes, ...report.samples.map(row => row.memoryBytes)];
  report.memoryGrowthBytes = memory.at(-1) - memory[0];
  report.peakMemoryGrowthBytes = Math.max(...memory) - memory[0];
} catch (error) {
  report.failedCheckpoint = checkpoint;
  if (error instanceof DeadlineExpired) fail('deadline', error.message);
  else fail('runner', `${checkpoint}: ${error.message}`);
}
playing = false;
// Closing the browser ends any operation that is still stalled.
let stuck = false;
for (const [name, close] of [['browser shutdown', () => browser?.close()], ['preview shutdown', () => server?.close()]]) {
  await within(name, close, 30_000).catch(error => {
    fail(name, error.message);
    stuck ||= error instanceof DeadlineExpired;
  });
}
report.passed = report.errors.length === 0 && report.elapsedSeconds >= minutes * 60
  && report.peakMemoryGrowthBytes < report.memoryLimitBytes;
await writeFile(values.output, JSON.stringify(report, null, 2) + '\n');
console.info(`${values.output}: ${report.passed ? 'PASS' : 'FAIL'}`);
if (!report.passed) process.exitCode = 1;
// A browser or server that would not close must not keep the runner alive.
if (stuck) process.exit();
