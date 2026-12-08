import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { text } from 'node:stream/consumers';
import { test } from 'node:test';
import { chromium } from '@playwright/test';
import { launchOptions } from '../e2e/smoke/chromium.ts';
import { startPreview } from '../../tools/soak/preview.mjs';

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
    page.setDefaultTimeout(20_000);
    const requests = [];
    page.on('request', req => requests.push(req));
    const reports = [];
    page.on('console', message => {
      if (message.type() === 'error') reports.push(message.text());
    });
    await page.goto(preview.url + '?tier=webgl2');
    const state = name => page.locator('#state').filter({ hasText: new RegExp('^' + name + '$') }).waitFor();
    await state('title');
    const saved = { version: 1, currentState: 'hub', casesSolved: ['pump-house'], cluesFound: {}, statementsHeard: {} };
    await page.evaluate(data => localStorage.setItem('salt.save', JSON.stringify(data)), saved);
    await page.route('**/stability-proof.js?*', route => route.fulfill({
      contentType: 'text/javascript',
      body: `setTimeout(function stabilityProof() { throw new Error('stability proof'); }, 0);
        void Promise.reject('rejection proof');`,
    }));
    await page.addScriptTag({ url: './stability-proof.js?test-query=private' });
    await t.waitFor(() => assert.equal(reports.filter(line => line.includes('[game-error]')).length, 2));
    if (enabled) {
      await t.waitFor(() => assert.equal(envelopes.length, 2));
      const events = envelopes.map(([, , event]) => event);
      const build = (await page.locator('#build').innerText()).slice('build '.length);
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
  const state = page.locator('#state');
  await state.filter({ hasText: /^caseIntro$/ }).waitFor();
  await page.clock.fastForward(12_000);
  track.resolve();
  await state.filter({ hasText: /^storm$/ }).waitFor();
  assert.deepEqual(hangs, []);
  await page.clock.fastForward(12_000);
  await t.waitFor(() => assert.equal(hangs.length, 1));
  assert.match(hangs[0], /storm hang .*No game frame for \d+ ms/);
});
