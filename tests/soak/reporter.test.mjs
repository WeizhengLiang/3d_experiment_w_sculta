import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { after, test } from 'node:test';
import { chromium } from '@playwright/test';
import { launchOptions } from '../e2e/smoke/chromium.ts';
import { startPreview } from '../../tools/soak/preview.mjs';

const browserTimeout = 20_000;

// Tests that need no DSN can share one release build.
let sharedPreview;
const plainPreview = () => sharedPreview ??= startPreview();
after(async () => (await sharedPreview?.catch(() => undefined))?.close());

// Release builds have no state label (#64). Wait for what the player sees.
const landmarks = {
  title: page => page.getByRole('heading', { name: 'After the Salt Storm' }),
  hub: page => page.getByRole('heading', { name: 'The salt works' }),
  // The intro says that the scene is loading until Begin replaces that line.
  caseIntro: page => page.getByText('The scene is loading…', { exact: true }),
  // The storm toolbar holds only Pause; investigation adds the scene and evidence tools.
  storm: page => page.getByRole('navigation', { name: 'Investigation' })
    .filter({ has: page.getByRole('button', { name: 'Pause', exact: true }) })
    .filter({ hasNot: page.getByRole('button', { name: 'Explore scene', exact: true }) }),
};

// Begin appears when the case has loaded, and the storm waits for it (#63). Both waits start
// together, so one time limit still covers the load and the storm.
const beginStorm = (page, options) => Promise.all([
  page.getByRole('button', { name: 'Begin', exact: true }).click(options),
  landmarks.storm(page).waitFor(options),
]);

/** Fails when all the steps together take longer than the limit, even if one of them never ends. */
async function within(limit, steps) {
  const late = Promise.withResolvers();
  const timer = setTimeout(() => late.reject(new Error(`The page did not get there within ${limit} ms`)), limit);
  try {
    await Promise.race([steps(), late.promise]);
  } finally {
    clearTimeout(timer);
  }
}

/** Moves the page's paused clock until the condition is true. Call it inside `within`. */
async function runUntil(page, condition) {
  while (!await condition()) await page.clock.runFor(100);
}

for (const enabled of [false, true]) {
  test(`crash survives reload and restores saved progress (DSN ${enabled ? 'set' : 'unset'})`, async t => {
    const envelopes = [];
    const collector = createServer(async (req, res) => {
      const body = await text(req);
      envelopes.push(body.trim().split('\n').map(JSON.parse));
      res.writeHead(200, { 'access-control-allow-origin': '*' }).end('{}');
    });
    collector.listen(0, '127.0.0.1');
    await once(collector, 'listening');
    t.after(() => collector[Symbol.asyncDispose]());
    const preview = await startPreview(enabled ? `http://test@127.0.0.1:${collector.address().port}/29` : '');
    t.after(() => preview.close());
    const browser = await chromium.launch(launchOptions);
    t.after(() => browser.close());
    const page = await browser.newPage();
    page.setDefaultTimeout(browserTimeout);
    const requests = [];
    page.on('request', req => requests.push(req));
    const reports = [];
    page.on('console', message => {
      if (message.type() === 'error' && message.text().startsWith('[game-error] ')) reports.push(message.text());
    });
    await page.goto(preview.url + '?tier=webgl2');
    const state = name => landmarks[name](page).waitFor();
    await state('title');
    const build = (await page.locator('#build').innerText()).slice('build '.length);
    const saved = { version: 1, currentState: 'hub', casesSolved: ['pump-house'], cluesFound: {}, statementsHeard: {} };
    await page.evaluate(data => localStorage.setItem('salt.save', JSON.stringify(data)), saved);
    // Exercise browser task delivery beyond the Node test runner's one-second polling deadline.
    await page.route('**/stability-proof.js?*', route => route.fulfill({
      contentType: 'text/javascript',
      body: `setTimeout(function stabilityProof() {
        void Promise.reject('rejection proof');
        throw new Error('stability proof');
      }, 1_500);`,
    }));
    await page.addScriptTag({ url: './stability-proof.js?test-query=private' });
    const expectedReports = [
      `[game-error] ${build} title error Error stability proof`,
      `[game-error] ${build} title unhandledrejection UnhandledRejection rejection proof`,
    ];
    await t.waitFor(() => assert.deepEqual(reports.toSorted(), expectedReports), { timeout: browserTimeout });
    if (enabled) {
      await t.waitFor(() => assert.equal(envelopes.length, 2), { timeout: browserTimeout });
      const events = envelopes.map(([, , event]) => event);
      assert.deepEqual(events.map(event => event.tags.kind).sort(), ['error', 'unhandledrejection']);
      for (const [header, item] of envelopes) {
        assert.deepEqual(Object.keys(header).sort(), ['event_id', 'sdk', 'sent_at']);
        assert.deepEqual(item, { type: 'event' });
      }
      for (const event of events) {
        assert.equal(event.sdk.settings.infer_ip, 'never');
        assert.deepEqual(Object.keys(event.tags).sort(), ['kind', 'state']);
        assert.equal(event.release, build);
        assert.equal(event.tags.state, 'title');
        assert.deepEqual(Object.keys(event).sort(), [
          'event_id', 'exception', 'level', 'platform', 'release', 'sdk', 'tags', 'timestamp',
        ]);
      }
      const exception = events.find(event => event.tags.kind === 'error').exception.values[0];
      assert.equal(exception.value, 'stability proof');
      assert.deepEqual(exception.stacktrace.frames.map(frame => [frame.function, frame.filename]),
        [['stabilityProof', 'stability-proof.js']]);
      assert.ok(!JSON.stringify(envelopes).includes('test-query'));
      assert.equal(events.find(event => event.tags.kind === 'unhandledrejection').exception.values[0].value, 'rejection proof');
      t.diagnostic(JSON.stringify(envelopes.find(([, , event]) => event.tags.kind === 'error')));
    }
    await page.reload();
    await state('title');
    await page.getByRole('alert').filter({ hasText: /last save/i }).waitFor();
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await state('hub');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('salt.save'))), saved);
    await page.reload();
    await state('title');
    assert.equal(await page.getByRole('alert').count(), 0);
    if (!enabled) {
      assert.equal(envelopes.length, 0);
      assert.deepEqual(requests.filter(req => req.method() === 'POST' || new URL(req.url()).origin !== new URL(preview.url).origin).map(req => req.url()), []);
    }
  });
}

test('a delayed case load is quiet and a subsequent gameplay frame gap is reported', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const hangs = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) hangs.push(msg.text());
  });
  await page.clock.install();
  const track = Promise.withResolvers();
  t.after(() => track.resolve());
  await page.route('**/assets/tracks/case1.json', async route => {
    await track.promise;
    await route.continue();
  });
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  // Start opens the salt works (#65); its pump-house marker opens case 1.
  await page.getByRole('button', { name: /^The pump house/ }).click();
  await landmarks.caseIntro(page).waitFor();
  // The running test clock calls animation frames without waiting for the renderer, so on a slow
  // machine real time would decide the length of a frame gap. From here only the test moves it.
  await page.clock.pauseAt(await page.evaluate(() => Date.now()) + 12_000);
  const begin = page.getByRole('button', { name: 'Begin', exact: true });
  // As in beginStorm, one time limit covers the load, the press and the storm.
  await within(90_000, async () => {
    track.resolve();
    await runUntil(page, () => begin.isVisible());
    assert.deepEqual(hangs, []);
    // A pointer click waits for animation frames, which stand still between the steps of the clock.
    await begin.dispatchEvent('click');
    await runUntil(page, async () => await landmarks.storm(page).isVisible() && await page.locator('.salt-loading').isHidden());
  });
  assert.deepEqual(hangs, []);
  // The watchdog re-arms once the loading screen closes and the first storm frames are drawn.
  await page.locator('.salt-loading').waitFor({ state: 'hidden', timeout: browserTimeout });
  await page.clock.runFor(500);
  await page.clock.fastForward(12_000);
  await t.waitFor(() => assert.equal(hangs.length, 1), { timeout: browserTimeout });
  assert.match(hangs[0], /storm hang .*No game frame for \d+ ms/);
});

test('a slow hub scene load is quiet and a later hub frame gap is reported', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  const hangs = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) hangs.push(msg.text());
  });
  await page.clock.install();
  const model = Promise.withResolvers();
  t.after(() => model.resolve());
  await page.route('**/assets/models/family-house.glb', async route => {
    await model.promise;
    await route.continue();
  });
  await page.goto(preview.url + '?tier=webgl2');
  await landmarks.title(page).waitFor();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await landmarks.hub(page).waitFor();
  await page.clock.fastForward(12_000);
  assert.deepEqual(hangs, []);
  model.resolve();
  await page.getByText('Opening the salt works…').waitFor({ state: 'hidden', timeout: browserTimeout });
  await page.clock.runFor(500);
  await page.clock.fastForward(12_000);
  await t.waitFor(() => assert.equal(hangs.length, 1), { timeout: browserTimeout });
  assert.match(hangs[0], /hub hang .*No game frame for \d+ ms/);
});

test('a main-thread stall that starts in a non-loading transition is reported once', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const hangs = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) hangs.push(msg.text());
  });
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: /^The pump house/ }).click();
  await beginStorm(page, { timeout: 90_000 });
  await page.locator('.salt-loading').waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  const resume = page.getByRole('button', { name: 'Resume', exact: true });
  await resume.waitFor();
  // Let the paused game draw ordinary frames so the watchdog is watching.
  await page.waitForTimeout(1_000);
  assert.deepEqual(hangs, []);
  // Resume and hold the main thread for 11 s in the same task, before any frame is drawn.
  await resume.evaluate(button => {
    button.click();
    const end = performance.now() + 11_000;
    while (performance.now() < end) { /* A stalled transition. */ }
  });
  await t.waitFor(() => assert.equal(hangs.length, 1), { timeout: browserTimeout });
  // The resumed state is the one paused from; the storm can end before Pause is pressed.
  assert.match(hangs[0], / (storm|investigate) hang Error No game frame for \d+ ms$/);
  await page.waitForTimeout(2_000);
  assert.equal(hangs.length, 1);
});

test('a tab that becomes visible in play and draws no frame for 11 s is reported once', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const hangs = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) hangs.push(msg.text());
  });
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await landmarks.hub(page).waitFor();
  await page.getByText('Opening the salt works…').waitFor({ state: 'hidden', timeout: 90_000 });
  await page.locator('.salt-loading').waitFor({ state: 'hidden' });
  // Let the hub draw ordinary frames so the watchdog is watching.
  await page.waitForTimeout(1_000);
  assert.deepEqual(hangs, []);
  // In one task: 11 s hidden, then visible with no frame for another 11 s.
  await page.evaluate(() => {
    const show = hidden => {
      Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    const stall = () => {
      const end = performance.now() + 11_000;
      while (performance.now() < end) { /* No frame. */ }
    };
    show(true);
    stall();
    show(false);
    stall();
  });
  await t.waitFor(() => assert.equal(hangs.length, 1), { timeout: browserTimeout });
  // The gap counts from the moment the tab became visible, not from the last hidden frame.
  const [, gap] = hangs[0].match(/ hub hang Error No game frame for (\d+) ms$/) ?? [];
  assert.ok(Number(gap) > 10_000 && Number(gap) < 20_000, hangs[0]);
  await page.waitForTimeout(2_000);
  assert.equal(hangs.length, 1);
});

test('a superseded hub load does not keep the watchdog down in case 1', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const hangs = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) hangs.push(msg.text());
  });
  // The hub model never arrives, so the hub load stays pending for the whole test.
  await page.route('**/assets/models/family-house.glb', () => { /* Never answered. */ });
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await landmarks.hub(page).waitFor();
  // The pump-house marker opens case 1 while the hub is still loading.
  await page.getByText('Opening the salt works…').waitFor();
  await page.getByRole('button', { name: /^The pump house/ }).click();
  await beginStorm(page, { timeout: 90_000 });
  await page.locator('.salt-loading').waitFor({ state: 'hidden' });
  await page.waitForTimeout(1_000);
  assert.deepEqual(hangs, []);
  await page.evaluate(() => {
    const end = performance.now() + 11_000;
    while (performance.now() < end) { /* A stalled storm. */ }
  });
  await t.waitFor(() => assert.equal(hangs.length, 1), { timeout: browserTimeout });
  assert.match(hangs[0], / (storm|investigate) hang Error No game frame for \d+ ms$/);
  await page.waitForTimeout(2_000);
  assert.equal(hangs.length, 1);
});

test('a fault that repeats every frame is reported once, and at most ten reports are sent', async t => {
  const envelopes = [];
  const collector = createServer(async (req, res) => {
    const body = await text(req);
    envelopes.push(body.trim().split('\n').map(JSON.parse));
    res.writeHead(200, { 'access-control-allow-origin': '*' }).end('{}');
  });
  collector.listen(0, '127.0.0.1');
  await once(collector, 'listening');
  t.after(() => collector[Symbol.asyncDispose]());
  const preview = await startPreview(`http://test@127.0.0.1:${collector.address().port}/29`);
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().startsWith('[game-error] ')) reports.push(message.text());
  });
  await page.goto(preview.url + '?tier=webgl2');
  await landmarks.title(page).waitFor();
  // The same fault on 30 frames in a row, then 15 different faults.
  await page.route('**/flood-proof.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `window.floodFrames = 0;
      requestAnimationFrame(function floodProof() {
        if (++window.floodFrames < 30) requestAnimationFrame(floodProof);
        else for (let i = 0; i < 15; i++) setTimeout(() => { throw new Error('distinct proof ' + i); });
        throw new Error('flood proof');
      });`,
  }));
  await page.addScriptTag({ url: './flood-proof.js' });
  await page.waitForFunction(() => window.floodFrames === 30, undefined, { timeout: 60_000 });
  await t.waitFor(() => assert.equal(reports.length, 16), { timeout: browserTimeout });
  await t.waitFor(() => assert.equal(envelopes.length, 10), { timeout: browserTimeout });
  await page.waitForTimeout(2_000);
  assert.equal(reports.filter(line => line.endsWith(' title error Error flood proof')).length, 1);
  assert.equal(reports.length, 16);
  assert.equal(envelopes.length, 10);
  const sent = envelopes.map(([, , event]) => event.exception.values[0].value);
  assert.equal(new Set(sent).size, 10);
  assert.ok(sent.includes('flood proof'));
});

test('a lost WebGL context is reported and its crash note outlives later state changes', async t => {
  const preview = await startPreview();
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().startsWith('[game-error] ')) reports.push(message.text());
  });
  await page.goto(preview.url + '?tier=webgl2');
  await landmarks.title(page).waitFor();
  await page.locator('#scene').evaluate(canvas =>
    canvas.getContext('webgl2').getExtension('WEBGL_lose_context').loseContext());
  await t.waitFor(() => assert.ok(reports.some(line => line.endsWith(' title contextlost Error WebGL context lost'))),
    { timeout: browserTimeout });
  // The canvas stays dead, so a state change does not mean the game recovered.
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await landmarks.hub(page).waitFor();
  await page.reload();
  await landmarks.title(page).waitFor();
  await page.getByRole('alert').filter({ hasText: /stopped unexpectedly/ }).waitFor();
});

// Animation frames run through a gate. The test can drop every frame after a count, as a
// renderer that stops delivering callbacks does, hold the frames back until it releases
// them, as a busy machine does, or stall the next WebGL clear for 11 s, as a long shader
// compile does inside a frame.
function frameGate() {
  let held;
  const gate = {
    inFrame: false, stalledInFrame: undefined, stopAfter: Infinity, stallClear: false,
    hold() { held = []; },
    release() {
      const waiting = held;
      held = undefined;
      waiting.forEach(callback => window.requestAnimationFrame(callback));
    },
  };
  window.frameGate = gate;
  const raf = window.requestAnimationFrame.bind(window);
  let tick;
  window.requestAnimationFrame = callback => raf(time => {
    if (held) {
      held.push(callback);
      return;
    }
    if (time !== tick) {
      tick = time;
      gate.stopAfter--;
    }
    if (gate.stopAfter < 0) return;
    gate.inFrame = true;
    try {
      callback(time);
    } finally {
      gate.inFrame = false;
    }
  });
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (...args) {
    if (gate.stallClear) {
      gate.stallClear = false;
      gate.stalledInFrame = gate.inFrame;
      const end = performance.now() + 11_000;
      while (performance.now() < end) { /* Shaders compile. */ }
    }
    return clear.apply(this, args);
  };
}

// Open the salt works and change the frame gate in the same task in which its scene load
// ends, before the first frame after the load.
async function atHubLoadEnd(t, change) {
  const preview = await plainPreview();
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) reports.push(msg.text());
  });
  await page.addInitScript(frameGate);
  const model = Promise.withResolvers();
  t.after(() => model.resolve());
  await page.route('**/assets/models/family-house.glb', async route => {
    await model.promise;
    await route.continue();
  });
  await page.goto(preview.url + '?tier=webgl2');
  await landmarks.title(page).waitFor();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByText('Opening the salt works…').waitFor();
  await page.evaluate(change => {
    new MutationObserver((_, observer) => {
      if (document.body.textContent.includes('Opening the salt works…')) return;
      observer.disconnect();
      Object.assign(window.frameGate, change, { hubLoaded: true });
    }).observe(document.body, { subtree: true, childList: true, characterData: true });
  }, change);
  model.resolve();
  // The gate can stop rAF in the page, so poll on a timer.
  await page.waitForFunction(() => window.frameGate.hubLoaded, undefined, { polling: 100 });
  assert.deepEqual(reports, []);
  return { page, reports };
}

for (const [frames, when] of [[0, 'right after a scene load'], [2, 'after the two settling frames']]) {
  test(`a renderer that stops delivering frames ${when} is reported once`, async t => {
    const { page, reports } = await atHubLoadEnd(t, { stopAfter: frames });
    await t.waitFor(() => assert.equal(reports.length, 1), { timeout: browserTimeout });
    const [, gap] = reports[0].match(/ hub hang Error No game frame for (\d+) ms$/) ?? [];
    assert.ok(Number(gap) > 10_000 && Number(gap) < 13_000, reports[0]);
    assert.equal(await page.evaluate(() => window.frameGate.stopAfter < 0), true);
    await page.waitForTimeout(2_000);
    assert.equal(reports.length, 1);
  });
}

test('a long first frame after a scene load compiles shaders and is not a hang', async t => {
  const { page, reports } = await atHubLoadEnd(t, { stallClear: true });
  await page.waitForFunction(() => window.frameGate.stalledInFrame !== undefined, undefined, { polling: 100 });
  assert.equal(await page.evaluate(() => window.frameGate.stalledInFrame), true);
  await page.waitForTimeout(3_000);
  assert.deepEqual(reports, []);
});

// The case asks for its collapse track once its diorama has loaded. The hub's preload asks for the
// track too, but not with fetch.
const isCaseTrack = request =>
  request.resourceType() === 'fetch' && request.url().endsWith('/assets/tracks/case1.json');

// Go to the salt works with case 1's collapse track held back.
async function atHubWithTrackHeld(t) {
  const preview = await plainPreview();
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) reports.push(msg.text());
  });
  await page.addInitScript(frameGate);
  const track = Promise.withResolvers();
  t.after(() => track.resolve());
  await page.route('**/assets/tracks/case1.json', async route => {
    await track.promise;
    await route.continue();
  });
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByText('Opening the salt works…').waitFor({ state: 'hidden', timeout: 90_000 });
  // Let the hub draw ordinary frames so the watchdog is watching.
  await page.waitForTimeout(1_000);
  return { page, reports, track };
}

// The held frames would also stop Playwright's own waits, so these read the page at once.
async function assertCovered(page) {
  assert.equal(await page.locator('[data-action=begin]').count(), 0, 'Begin came before the picture');
  assert.equal(await landmarks.caseIntro(page).isVisible(), true);
  assert.equal(await page.locator('.salt-loading').isVisible(), true);
}

test('a case that loads for over 10 s without one frame is quiet, and a later gap on its intro is reported', async t => {
  const { page, reports, track } = await atHubWithTrackHeld(t);
  await page.getByRole('button', { name: /^The pump house/ }).evaluate(marker => {
    window.frameGate.hold();
    marker.click();
  });
  await page.waitForTimeout(11_000);
  assert.deepEqual(reports, []);
  const arrived = page.waitForEvent('requestfinished', isCaseTrack);
  track.resolve();
  await arrived;
  // The load ends, and the game's own timer looks for a hang once a second.
  await page.waitForTimeout(2_500);
  assert.deepEqual(reports, []);
  await assertCovered(page);
  await page.evaluate(() => window.frameGate.release());
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor({ timeout: 90_000 });
  await page.waitForTimeout(1_000);
  assert.deepEqual(reports, []);
  // The ready intro is play: the deadline started again when the loading screen closed.
  await page.evaluate(() => {
    const end = performance.now() + 11_000;
    while (performance.now() < end) { /* A stalled intro. */ }
  });
  await t.waitFor(() => assert.equal(reports.length, 1), { timeout: browserTimeout });
  assert.match(reports[0], / caseIntro hang Error No game frame for \d+ ms$/);
});

test('a track that arrives while no frame runs leaves the loading screen up until the picture, and is not a hang', async t => {
  const { page, reports, track } = await atHubWithTrackHeld(t);
  await Promise.all([
    page.waitForRequest(isCaseTrack, { timeout: 90_000 }),
    page.getByRole('button', { name: /^The pump house/ }).click(),
  ]);
  // As when the renderer compiles the shaders of the new diorama.
  await page.evaluate(() => window.frameGate.hold());
  track.resolve();
  // A deadline that started at the end of the load would pass within this time.
  await page.waitForTimeout(13_000);
  assert.deepEqual(reports, []);
  await assertCovered(page);
  await page.evaluate(() => window.frameGate.release());
  await page.getByRole('button', { name: 'Begin', exact: true }).waitFor({ timeout: 90_000 });
  assert.equal(await page.locator('.salt-loading').isVisible(), false);
  await page.waitForTimeout(2_500);
  assert.deepEqual(reports, []);
});

test('a frame gap on the screen of a case that failed to open is reported', async t => {
  const preview = await plainPreview();
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', msg => {
    if (msg.type() === 'error' && msg.text().includes('[game-error]')) reports.push(msg.text());
  });
  await page.route('**/assets/tracks/case1.json', route => route.fulfill({ status: 503 }));
  await page.goto(preview.url + '?tier=webgl2');
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByText('Opening the salt works…').waitFor({ state: 'hidden', timeout: 90_000 });
  await page.getByRole('button', { name: /^The pump house/ }).click();
  // The case stays on its intro screen, where the player chooses Try again or Return.
  await page.getByRole('alert').filter({ hasText: 'The case could not be opened.' }).waitFor({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Try again', exact: true }).waitFor();
  await page.locator('.salt-loading').waitFor({ state: 'hidden' });
  // Let the screen draw ordinary frames so the watchdog is watching.
  await page.waitForTimeout(1_000);
  assert.deepEqual(reports, []);
  await page.evaluate(() => {
    const end = performance.now() + 11_000;
    while (performance.now() < end) { /* A stalled choice screen. */ }
  });
  await t.waitFor(() => assert.equal(reports.length, 1), { timeout: browserTimeout });
  assert.match(reports[0], / caseIntro hang Error No game frame for \d+ ms$/);
  await page.waitForTimeout(2_000);
  assert.equal(reports.length, 1);
});

test('one message from two call sites, or in two states, is reported as separate faults', async t => {
  const envelopes = [];
  const collector = createServer(async (req, res) => {
    const body = await text(req);
    envelopes.push(body.trim().split('\n').map(JSON.parse));
    res.writeHead(200, { 'access-control-allow-origin': '*' }).end('{}');
  });
  collector.listen(0, '127.0.0.1');
  await once(collector, 'listening');
  t.after(() => collector[Symbol.asyncDispose]());
  const preview = await startPreview(`http://test@127.0.0.1:${collector.address().port}/29`);
  t.after(() => preview.close());
  const browser = await chromium.launch(launchOptions);
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(browserTimeout);
  const reports = [];
  page.on('console', message => {
    if (message.type() === 'error' && message.text().startsWith('[game-error] ')) reports.push(message.text());
  });
  await page.goto(preview.url + '?tier=webgl2');
  await landmarks.title(page).waitFor();
  const build = (await page.locator('#build').innerText()).slice('build '.length);
  await page.route('**/same-message.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: `window.firstSite = function firstSite() { throw new Error('same message'); };
      window.secondSite = function secondSite() { throw new Error('same message'); };
      setTimeout(firstSite);
      setTimeout(secondSite);
      setTimeout(firstSite);`,
  }));
  await page.addScriptTag({ url: './same-message.js' });
  await t.waitFor(() => assert.equal(reports.length, 2), { timeout: browserTimeout });
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await landmarks.hub(page).waitFor();
  await page.evaluate(() => {
    setTimeout(window.firstSite);
    setTimeout(window.firstSite);
  });
  await t.waitFor(() => assert.equal(envelopes.length, 3), { timeout: browserTimeout });
  await page.waitForTimeout(2_000);
  const fault = `error Error same message`;
  assert.deepEqual(reports, [`[game-error] ${build} title ${fault}`, `[game-error] ${build} title ${fault}`,
    `[game-error] ${build} hub ${fault}`]);
  assert.equal(envelopes.length, 3);
  const sent = envelopes.map(([, , event]) =>
    [event.tags.state, event.exception.values[0].stacktrace.frames.at(-1).function]);
  assert.deepEqual(sent.toSorted(), [['hub', 'firstSite'], ['title', 'firstSite'], ['title', 'secondSite']]);
});
