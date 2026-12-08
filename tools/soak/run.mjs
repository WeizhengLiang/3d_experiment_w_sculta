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

async function playCase(page, first) {
  const button = name => page.getByRole('button', { name, exact: true });
  // Start opens the salt works (#65); the pump-house marker opens case 1 when open or solved.
  if (first) await button('Start').click();
  // Forget case 1's clues so every cycle finds them all again by keyboard.
  await page.evaluate(caseId => {
    const save = JSON.parse(localStorage.getItem('salt.save') ?? 'null');
    if (!save?.cluesFound?.[caseId]) return;
    delete save.cluesFound[caseId];
    localStorage.setItem('salt.save', JSON.stringify(save));
  }, caseOne.id);
  await page.getByRole('button', { name: /^The pump house/ }).click();
  // Release builds have no state label (#64): the storm toolbar holds only Pause.
  await page.getByRole('navigation', { name: 'Investigation' })
    .filter({ has: button('Pause') }).filter({ hasNot: button('Explore scene') }).waitFor({ timeout: 90_000 });
  await button('Explore scene').waitFor({ timeout: 180_000 });
  await button('Pause').click();
  await button('Resume').click();
  assert.deepEqual(await foundClues(page), [], 'Clues found before the keyboard sweep');
  const cluesFound = await examineClues(page);
  for (const { id } of caseOne.characters) {
    await page.locator(`button[data-action="talk-${id}"]`).click();
    const lines = caseOne.statements.filter(line => line.characterId === id);
    for (let i = 1; i < lines.length; i++) await button('Next statement').click();
    await button('Back').click();
  }
  await button('Notebook').click();
  await button('Back').click();
  await button('Deduction board').click();
  for (const { statementId, clueId } of caseOne.answer.links) {
    for (const id of [statementId, clueId]) await page.locator(`button[data-evidence="${id}"]`).click();
  }
  await page.locator(`input[value="${caseOne.answer.causeId}"]`).check();
  await button('Submit deduction').click();
  await button('Return to salt works').click();
  await page.getByRole('button', { name: /^The pump house/ }).waitFor();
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
    await page.getByRole('button', { name: 'Explore scene', exact: true }).click();
    const seen = new Set();
    while (await canvas.evaluate(el => el === document.activeElement)) {
      const name = (await live.textContent())?.trim();
      if (!name || seen.has(name)) break;
      seen.add(name);
      if (!villagers.has(name)) await page.keyboard.press('Enter');
      if ((await foundClues(page)).length === caseOne.clues.length) break sweep;
      await page.keyboard.press(key);
    }
  }
  const found = await foundClues(page);
  assert.deepEqual(found.toSorted(), caseOne.clues.map(clue => clue.id).toSorted(), 'Clues found by keyboard');
  return found.length;
}

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const report = {
  startedAt: new Date().toISOString(), targetMinutes: minutes, passed: false,
  // The preview is built from the working tree, so a dirty tree is not the named commit.
  commit: git('rev-parse', 'HEAD'), dirty: git('status', '--porcelain') !== '',
  memoryMetric: 'Chromium CDP Runtime.getHeapUsage usedSize + backingStorageSize, after GC at the hub',
  memoryLimitBytes: 50_000_000,
  errors: [], samples: [],
};
const fail = (source, message) => {
  report.errors.push({ time: new Date().toISOString(), source, message });
  console.error(source, message);
};

let server, browser;
try {
  server = await startPreview();
  browser = await chromium.launch(launchOptions);
  report.browser = browser.version();
  report.viewport = { width: 1280, height: 720 };
  report.deviceScaleFactor = 0.5;
  const page = await browser.newPage({
    viewport: report.viewport, deviceScaleFactor: report.deviceScaleFactor, reducedMotion: 'reduce',
  });
  page.setDefaultTimeout(20_000);
  page.on('pageerror', error => fail('pageerror', error.message));
  page.on('crash', () => fail('crash', 'Chromium renderer crashed'));
  page.on('console', msg => { if (msg.type() === 'error') fail('console', msg.text()); });
  page.on('requestfailed', req => fail('request', req.url() + ' ' + req.failure()?.errorText));
  page.on('response', res => { if (res.status() >= 400) fail('http', res.status() + ' ' + res.url()); });
  await page.addInitScript(() => {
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
  });
  await page.goto(server.url + '?tier=webgl2');
  await page.getByRole('heading', { name: 'After the Salt Storm' }).waitFor();
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) fail('navigation', 'Unexpected game reload'); });
  const backend = await page.locator('#scene').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    if (!gl) return null;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return { version: gl.getParameter(gl.VERSION), renderer: ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) };
  });
  assert.ok(backend, 'Expected a live WebGL 2 context');
  report.tier = 'webgl2';
  report.backend = backend;
  report.buildId = (await page.locator('#build').innerText()).replace(/^build /, '');
  const cdp = await page.context().newCDPSession(page);
  async function sample() {
    await cdp.send('HeapProfiler.collectGarbage');
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    const frameTime = await page.evaluate(() => window.takeSoakFrames());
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
  fail('runner', error.message);
} finally {
  await browser?.close().catch(error => fail('browser shutdown', error.message));
  await server?.close().catch(error => fail('preview shutdown', error.message));
  report.passed = report.errors.length === 0 && report.elapsedSeconds >= minutes * 60
    && report.peakMemoryGrowthBytes < report.memoryLimitBytes;
  await writeFile(values.output, JSON.stringify(report, null, 2) + '\n');
  console.info(`${values.output}: ${report.passed ? 'PASS' : 'FAIL'}`);
}
if (!report.passed) process.exitCode = 1;
