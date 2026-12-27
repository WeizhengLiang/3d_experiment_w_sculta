// Builds the game with its test hook and the capture stage, opens it in the best browser
// that this machine can run, and drives it one requested frame at a time.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { build } from 'vite';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const size = { width: 1920, height: 1080 };
export const tiers = ['webgpu-high', 'webgpu-low', 'webgl2'];

const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
export const source = () => ({
  commit: git('rev-parse', '--short=12', 'HEAD'), dirty: git('status', '--porcelain') !== '',
});

/** Builds a release bundle of the working tree, plus the test hook and stage.ts. */
async function bundle() {
  const outDir = await mkdtemp(join(tmpdir(), 'salt-capture-'));
  const config = {
    root, mode: 'production', logLevel: 'warn',
    define: { 'import.meta.env.VITE_TEST_HOOKS': '"1"', __BUILD_ID__: JSON.stringify(source().commit) },
    plugins: [{
      name: 'capture-stage',
      transformIndexHtml: {
        order: 'pre',
        // Before main.ts, so that the stage is in place when the game starts its systems.
        handler: html => html.replace('<script type="module"',
          '<script type="module" src="/tools/capture/stage.ts"></script>\n    $&'),
      },
    }],
    build: { outDir, emptyOutDir: true },
  };
  const remove = () => rm(outDir, { recursive: true, force: true });
  try {
    await build(config);
    return { outDir, remove };
  } catch (error) {
    await remove();
    throw error;
  }
}

// Playwright answers every request from the bundle, so no capture needs a port or a network.
// Browsers offer WebGPU only to a secure origin, and localhost counts as one.
const origin = 'http://localhost/';
function serve(context, outDir) {
  return context.route('**/*', async route => {
    const path = decodeURIComponent(new URL(route.request().url()).pathname);
    const file = join(outDir, path === '/' ? 'index.html' : path);
    if (!file.startsWith(outDir) || !existsSync(file)) return route.fulfill({ status: 404 });
    return route.fulfill({ path: file, ...(file.endsWith('.wasm') && { contentType: 'application/wasm' }) });
  });
}

// Best first. The last one runs where macOS blocks Chromium's helper processes and the GPU.
const common = ['--lang=en-US', '--enable-unsafe-webgpu'];
const software = [...common, '--use-angle=swiftshader-webgl', '--enable-unsafe-swiftshader', '--use-webgpu-adapter=swiftshader'];
const browsers = [
  { channel: 'chromium', args: [...common, '--enable-gpu'] },
  { args: [...common, '--enable-gpu'] },
  { args: software },
  { args: [...software, '--single-process', '--in-process-gpu'] },
];

async function graphics() {
  const gl = document.createElement('canvas').getContext('webgl2');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const adapter = await navigator.gpu?.requestAdapter();
  return {
    webgpu: adapter && [adapter.info.vendor, adapter.info.architecture].filter(Boolean).join(' '),
    webgl2: info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl && 'unnamed',
  };
}

/** What a browser offers. Throws if it cannot start here. */
async function inspect(options) {
  const browser = await chromium.launch({ ...options, timeout: 30_000 });
  try {
    const page = await browser.newPage();
    await page.route(origin, route => route.fulfill({ contentType: 'text/html', body: '' }));
    await page.goto(origin);
    return { options, version: browser.version(), offers: await page.evaluate(graphics) };
  } finally {
    await browser.close().catch(() => {});
  }
}

class TierError extends Error {}

async function open(options, outDir, tier, save) {
  // A new browser each time: no capture inherits another's cache, storage or GPU state.
  const browser = await chromium.launch(options);
  try {
    const game = await Game.open(browser, outDir, tier, save);
    const runs = await game.page.evaluate(() => window.__salt.tier);
    if (runs !== tier) throw new TierError(`The game runs ${runs}, not ${tier}`);
    return game;
  } catch (error) {
    await browser.close();
    throw error;
  }
}

/** The game falls back to WebGL 2 where WebGPU does not start. That can pass, so ask three times. */
async function openAt(options, outDir, tier, save) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await open(options, outDir, tier, save);
    } catch (error) {
      if (!(error instanceof TierError) || attempt === 3) throw error;
    }
  }
}

/** The first browser in which the game runs WebGPU, or else the first that offers WebGL 2. */
async function choose(outDir, requested) {
  const wanted = requested ?? 'webgpu-high';
  const refused = [];
  let fallback;
  for (const options of browsers) {
    let found;
    try {
      found = await inspect(options);
    } catch (error) {
      refused.push(error.message.split('\n')[0]);
      continue;
    }
    if (found.offers.webgl2) fallback ??= found;
    if (wanted === 'webgl2') {
      if (fallback) break;
      continue;
    }
    if (!found.offers.webgpu) continue;
    try {
      // An adapter on offer does not prove that the game can use it, so open the game once to see.
      await (await openAt(options, outDir, wanted)).close();
      return { ...found, tier: wanted };
    } catch (error) {
      if (!(error instanceof TierError)) throw error;
      refused.push(`${error.message}, on ${found.offers.webgpu}`);
    }
  }
  if (!fallback || (requested && requested !== 'webgl2')) {
    throw new Error(`No Chromium here could run the game${requested ? ` at ${requested}` : ''}. ` +
      `If none is installed, run npx playwright install chromium\n${refused.join('\n')}`);
  }
  if (!requested) console.warn('The game could not start WebGPU here. Every capture of this run uses webgl2.');
  return { ...fallback, tier: 'webgl2' };
}

/** @param {string} [requested] a lower tier for quick drafts; by default the highest that the game can run. */
export async function openStudio(requested) {
  const { outDir, remove } = await bundle();
  try {
    // Settled once, before the first job, so that one run never mixes browsers or tiers.
    const { options, version, offers, tier } = await choose(outDir, requested);
    // Only the renderer in use. A browser can offer a WebGPU adapter that the game does not draw with.
    const graphics = tier === 'webgl2' ? offers.webgl2 : offers.webgpu;
    console.log(`Capturing ${tier} on ${graphics}`);
    return {
      about: { ...source(), browser: version, graphics, tier },
      /** Runs one job. Every browser that the job opens closes when it ends, also when it fails. */
      async job(run) {
        const games = [];
        try {
          return await run({
            /** Opens the game on its title screen, on a first visit or with saved progress. */
            async open(save) {
              const game = await openAt(options, outDir, tier, save);
              games.push(game);
              return game;
            },
          });
        } finally {
          await Promise.all(games.map(game => game.close()));
        }
      },
      close: remove,
    };
  } catch (error) {
    await remove();
    throw error;
  }
}

const loadMs = 120_000;
const callMs = 60_000;

export class Game {
  errors = [];

  static async open(browser, outDir, tier, save) {
    const page = await browser.newPage({ viewport: size, deviceScaleFactor: 1, reducedMotion: 'reduce' });
    await serve(page.context(), outDir);
    const game = new Game(page);
    page.setDefaultTimeout(loadMs);
    page.on('pageerror', error => game.errors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') game.errors.push(message.text()); });
    await page.addInitScript(save => {
      if (save) localStorage.setItem('salt.save', JSON.stringify(save));
    }, save && { version: 1, casesSolved: [], cluesFound: {}, statementsHeard: {}, currentState: 'hub', ...save });
    await page.goto(origin + '?tier=' + tier);
    // #hud holds only the build footer and error notices. picture() refuses to run over a notice.
    await page.addStyleTag({ content: '#hud { display: none } .plate :is(#ui, .salt-loading) { visibility: hidden }' });
    await page.waitForFunction(() => window.__salt, null, { timeout: 60_000 })
      .catch(error => { game.check(); throw error; });
    await game.until('title', () => window.__salt.ready() && window.__salt.state() === 'title');
    return game;
  }

  constructor(page) { this.page = page; }

  /** Calls stage.ts. Playwright puts no limit on evaluate, so a stalled frame gets one here. */
  async stage(method, ...args) {
    let timer;
    const expired = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error(`stage.${method} did not finish within ${callMs / 1000} s`)), callMs);
    });
    try {
      return await Promise.race([
        this.page.evaluate(([method, args]) => window.__capture[method](...args), [method, args]), expired,
      ]);
    } catch (error) {
      this.check();
      throw error;
    } finally {
      clearTimeout(timer);
    }
  }

  step(ticks) { return this.stage('step', ticks); }

  /** Draws frames, without moving the game clock, until the page meets the condition. */
  async until(name, condition, arg) {
    const deadline = Date.now() + loadMs;
    while (!await this.page.evaluate(condition, arg)) {
      this.check();
      if (Date.now() > deadline) throw new Error(`Still waiting for ${name}`);
      await this.stage('draw');
    }
  }

  reach(state) {
    return this.until(state, state => window.__salt.ready() && window.__salt.state() === state &&
      document.querySelector('.salt-loading').hidden && !document.querySelector('.works-routes [role=status]'), state);
  }

  /** Presses a control without a pointer, whose resting place would highlight something. */
  press(selector) { return this.page.locator(selector).dispatchEvent('click'); }

  check() {
    if (this.errors.length) throw new Error('The game reported: ' + this.errors.join(' | '));
  }

  async hud(shown) {
    await this.page.evaluate(shown => document.documentElement.classList.toggle('plate', !shown), shown);
  }

  state() { return this.page.evaluate(() => window.__salt.state()); }

  /** The drawn frame with the interface over it, as a lossless PNG. */
  async picture() {
    // A late font would swap the lettering between two frames, or between two runs.
    await this.stage('fonts');
    const notices = await this.page.locator('[role=alert]').allTextContents();
    if (notices.length) this.errors.push(...notices);
    this.check();
    // The same pixels as page.screenshot() in a third of the time, because it compresses less.
    this.devtools ??= await this.page.context().newCDPSession(this.page);
    const { data } = await this.devtools.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true });
    return Buffer.from(data, 'base64');
  }

  close() { return this.page.context().browser().close(); }
}
