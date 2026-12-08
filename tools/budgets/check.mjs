import { appendFile, mkdtempDisposable, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from '@playwright/test';
import { build, preview } from 'vite';
import { launchOptions } from '../../tests/e2e/smoke/chromium.ts';
import { byteFailures, readLimits } from './limits.mjs';
import { recordTransfers } from './transfer.mjs';

// Observe a real WebGL draw on the release build. Mark the end of the JS turn
// which submitted that frame, including the lens pass.
function markFirstFrames() {
  const draw = WebGL2RenderingContext.prototype.drawElements;
  let lastMark;
  WebGL2RenderingContext.prototype.drawElements = function (...args) {
    draw.apply(this, args);
    if (this.canvas.id !== 'scene') return;
    const state = document.getElementById('state')?.textContent;
    if (lastMark === state || (state !== 'title' && state !== 'storm')) return;
    lastMark = state;
    queueMicrotask(() => performance.mark('drawn-' + state));
    if (state === 'storm') WebGL2RenderingContext.prototype.drawElements = draw;
  };
}

async function visit(context, url, mbps) {
  const page = await context.newPage();
  try {
    const session = await context.newCDPSession(page);
    const bytesAt = recordTransfers(session);
    await session.send('Network.enable');
    await session.send('Performance.enable');
    await session.send('Network.emulateNetworkConditions', {
      offline: false, latency: 0, downloadThroughput: mbps * 1_000_000 / 8, uploadThroughput: -1,
    });
    await page.addInitScript(markFirstFrames);
    await page.goto(url, { waitUntil: 'commit' });
    async function milestone(state) {
      const handle = await page.waitForFunction(state => performance.getEntriesByName('drawn-' + state)[0]?.startTime,
        state, { timeout: 90_000 });
      return handle.jsonValue();
    }
    const titleMs = await milestone('title');
    await page.getByRole('button', { name: 'Start', exact: true }).click({ force: true });
    const caseMs = await milestone('storm');
    const { metrics } = await session.send('Performance.getMetrics');
    const origin = metrics.find(metric => metric.name === 'NavigationStart')?.value;
    if (!origin) throw new Error('Chromium did not report the navigation clock origin');
    return {
      title: { ms: titleMs, bytes: bytesAt(origin + titleMs / 1000) },
      case1: { ms: caseMs, bytes: bytesAt(origin + caseMs / 1000) },
    };
  } finally {
    await page.close();
  }
}

async function check() {
  const limits = readLimits(await readFile(new URL('../../docs/bar.md', import.meta.url), 'utf8'));
  await using output = await mkdtempDisposable(join(tmpdir(), 'salt-budget-'));
  await build({ build: { outDir: output.path, emptyOutDir: true }, define: { 'import.meta.env.VITE_TEST_HOOKS': '"0"' } });
  const server = await preview({
    build: { outDir: output.path }, preview: { host: '127.0.0.1', port: 0 },
    plugins: [{
      name: 'budget-preview-cache',
      configurePreviewServer(server) {
        server.middlewares.use((req, res, next) => {
          // Match preview/serve.py, which serves files as-is, caches assets,
          // and revalidates the entry document.
          req.headers['accept-encoding'] = 'identity';
          res.setHeader('Cache-Control', req.url?.startsWith('/assets/')
            ? 'public, max-age=31536000, immutable' : 'no-cache');
          next();
        });
      },
    }],
  });
  try {
    const browser = await chromium.launch(launchOptions);
    try {
      // A fresh context starts empty. Close the cold page and navigate in a
      // second page of the same context to retain HTTP cache, never a live scene.
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const url = new URL('?tier=webgl2', server.resolvedUrls.local[0]).href;
      const cold = await visit(context, url, limits.mbps);
      if (!(cold.title.bytes > 0 && cold.case1.bytes >= cold.title.bytes)) {
        throw new Error('Missing or inconsistent cold transfer measurements');
      }
      const warm = await visit(context, url, limits.mbps);
      const lines = [
        `Loading budget at ${limits.mbps} Mbps, WebGL 2, identity encoding. Both milestones are cumulative from navigation.`,
        '', '| Visit | Milestone | Transferred | Time | Cold byte cap |', '| --- | --- | ---: | ---: | ---: |',
      ];
      for (const [visit, run] of Object.entries({ cold, warm })) {
        for (const [key, { bytes, ms }] of Object.entries(run)) {
          lines.push(`| ${visit} | ${key === 'title' ? 'Title' : 'Case 1'} | ${bytes} B | ${(ms / 1000).toFixed(3)} s | ${visit === 'cold' ? limits[key] + ' B' : '—'} |`);
        }
      }
      const failures = byteFailures(limits, { title: cold.title.bytes, case1: cold.case1.bytes });
      lines.push('', failures.length ? 'FAIL — cold byte budget exceeded for ' + failures.join(', ') : 'PASS — both cold byte budgets met.');
      const report = lines.join('\n') + '\n';
      console.log(report);
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, report);
      if (failures.length) process.exitCode = 1;
    } finally {
      await browser.close();
    }
  } finally {
    await server.close();
  }
}

await check();
