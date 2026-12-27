// node --test tools/capture/browser.test.mjs
// Runs the real game in real browsers, and makes them fail in the ways that spoil a capture.
import assert from 'node:assert/strict';
import test, { afterEach, beforeEach } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from '@playwright/test';
import { openStudio } from './game.mjs';
import { cases, openCase, walks } from './screens.mjs';

const launch = chromium.launch;
let launched;
let asked; // The options of every launch, in order.
let standIn; // Options to launch with, whatever the tools ask for.
let breakWebGPU; // Decides for each new browser. Its adapter stays on offer, as when a GPU runs out of devices.
let onPage; // Prepares each new page before the game opens in it.
beforeEach(() => {
  launched = [];
  asked = [];
  standIn = undefined;
  breakWebGPU = () => false;
  onPage = () => {};
  chromium.launch = async options => {
    asked.push(options);
    const browser = await launch.call(chromium, standIn ?? options);
    launched.push(browser);
    const broken = breakWebGPU(options);
    const newPage = browser.newPage.bind(browser);
    browser.newPage = async options => {
      const page = await newPage(options);
      if (broken) await page.addInitScript(() => { GPUAdapter.prototype.requestDevice = async () => { throw new Error('No device'); }; });
      await onPage(page);
      return page;
    };
    return browser;
  };
});
afterEach(async () => {
  chromium.launch = launch;
  await Promise.all(launched.map(browser => browser.close())); // One left open keeps this process alive.
});
const allClosed = () => launched.every(browser => !browser.isConnected());
const tierOf = game => game.page.evaluate(() => window.__salt.tier);

/** Opens a studio for one test. */
async function studioFor(t, tier) {
  const studio = await openStudio(tier);
  t.after(() => studio.close());
  return studio;
}

test('an intro is the same picture when its models come after the preload', async t => {
  const studio = await studioFor(t);
  const intro = late => studio.job(async ({ open }) => {
    const job = { async open(save) {
      const game = await open(save);
      await game.page.route('**/*.glb', async route => {
        // The preload reads by XHR, so this holds only the scene's own loading.
        if (late && route.request().resourceType() === 'fetch' && await game.state() === 'caseIntro') {
          await game.page.waitForFunction(() => document.querySelector('.salt-loading progress').value === 99);
          await sleep(1000);
        }
        return route.fallback();
      });
      return game;
    } };
    let picture;
    await openCase(job, cases[0], async game => {
      await game.stage('draw');
      picture = await game.picture();
      assert.equal(await game.stage('diorama'), cases[0].dioramaId);
    });
    return picture;
  });
  const [late, usual] = await Promise.all([intro(true), intro(false)]);
  assert.ok(late.equals(usual));
});

test('a picture waits for lettering that comes late', async t => {
  const studio = await studioFor(t);
  const title = late => studio.job(async ({ open }) => {
    const game = await open();
    await game.stage('draw');
    const picture = game.picture();
    if (late) setTimeout(late, 1000);
    return picture;
  });
  const usual = await title();
  let release;
  const held = new Promise(resolve => { release = resolve; });
  let requests = 0;
  onPage = page => page.route('**/*.woff2', async route => {
    requests++;
    await held;
    return route.fallback();
  });
  const late = await title(release);
  assert.ok(requests > 0);
  assert.ok(late.equals(usual));
});

test('a long wait between two frames is not a hang', async t => {
  const studio = await studioFor(t);
  await studio.job(async job => {
    const game = await openCase(job, cases[0]);
    await game.stage('draw');
    await game.page.evaluate(() => {
      const now = performance.now.bind(performance);
      performance.now = () => now() + 60_000;
    });
    await sleep(1500); // The game's own timer looks for a hang once a second.
    await game.stage('draw');
    game.check();
  });
});

test('a browser that loses WebGPU is replaced, and the tier holds', async t => {
  const studio = await studioFor(t);
  if (studio.about.tier !== 'webgpu-high') return t.skip('The game cannot run WebGPU on this machine');
  let failures = 1;
  breakWebGPU = () => failures-- > 0;
  assert.equal(await studio.job(async ({ open }) => tierOf(await open())), 'webgpu-high');
  breakWebGPU = () => true;
  await assert.rejects(studio.job(({ open }) => open()), /runs webgl2, not webgpu-high/);
  assert.equal(studio.about.tier, 'webgpu-high');
  assert.ok(allClosed());
});

test('a browser that cannot start WebGPU gives way to one that can', async t => {
  const usual = await studioFor(t);
  if (usual.about.tier !== 'webgpu-high') return t.skip('The game cannot run WebGPU on this machine');
  // One working browser plays them all, because a sandbox may refuse the others.
  standIn = asked.at(-1);
  asked = [];
  const first = options => options.channel === 'chromium';
  breakWebGPU = first;
  const studio = await studioFor(t);
  assert.ok(first(asked[0]));
  assert.equal(studio.about.tier, 'webgpu-high');
  assert.equal(await studio.job(async ({ open }) => tierOf(await open())), 'webgpu-high');
  assert.ok(!first(asked.at(-1)));
  assert.ok(allClosed());
});

test('the report names the renderer that draws, not the WebGPU adapter on offer', async t => {
  const studio = await studioFor(t, 'webgl2');
  const drawing = await studio.job(async ({ open }) => (await open()).page.evaluate(() => {
    const gl = document.querySelector('#scene').getContext('webgl2');
    return gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
  }));
  assert.equal(studio.about.graphics, drawing);
});

test('where the game cannot use the WebGPU on offer, every job runs WebGL 2', async t => {
  breakWebGPU = () => true;
  const studio = await studioFor(t);
  assert.equal(studio.about.tier, 'webgl2');
  breakWebGPU = () => false;
  assert.equal(await studio.job(async ({ open }) => tierOf(await open())), 'webgl2');
});

test('a walk that fails leaves no browser open', async t => {
  const studio = await studioFor(t, 'webgl2');
  for (const walk of walks.slice(0, 2)) {
    let opened;
    await assert.rejects(studio.job(job => walk.run(job, game => {
      opened = game.page.context().browser();
      assert.ok(opened.isConnected());
      throw new Error('no picture');
    })), /no picture/);
    assert.ok(!opened.isConnected());
  }
  assert.ok(allClosed());
});
