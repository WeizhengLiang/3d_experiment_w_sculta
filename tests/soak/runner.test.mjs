import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const faults = new URL('./soak-faults.mjs', import.meta.url).href;
// CI builds the preview and loads the hub two to three times slower than a laptop.
// No fault below lets the run play past the first second of case 1's storm.
const runLimitMs = 5 * 60_000;

// Run the real soak runner for one cycle with a fault in its page.
async function soakWith(t, fault) {
  const dir = await mkdtemp(join(tmpdir(), 'salt-soak-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const output = join(dir, 'report.json');
  const child = spawn(process.execPath,
    ['--import', faults, 'tools/soak/run.mjs', '--minutes', '0.01', '--output', output],
    { cwd: root, env: { ...process.env, SOAK_FAULT: fault, SOAK_FAULT_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  child.stdout.on('data', chunk => { log += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });
  const exited = once(child, 'exit');
  // SIGTERM lets Playwright close its browser; SIGKILL follows if that does not end it.
  let stopped = false;
  const stop = setTimeout(() => {
    stopped = true;
    child.kill('SIGTERM');
    setTimeout(() => child.kill('SIGKILL'), 30_000).unref();
  }, runLimitMs);
  const [code] = await exited;
  clearTimeout(stop);
  assert.ok(!stopped, `The soak runner did not finish within ${runLimitMs / 60_000} minutes:\n${log}`);
  return { code, log, dir, report: JSON.parse(await readFile(output, 'utf8')) };
}

test('the soak fails at the hub, and takes no sample, when the salt works never finishes loading', async t => {
  const { code, log, report } = await soakWith(t, 'hub-stall');
  assert.equal(code, 1, log);
  assert.equal(report.passed, false);
  assert.equal(report.failedCheckpoint, 'salt works loaded');
  assert.equal(report.warmup, undefined);
  assert.deepEqual(report.samples, []);
});

test('the soak fails at the hub, and takes no sample, when the salt works fails to load', async t => {
  const { code, log, report } = await soakWith(t, 'hub-error');
  assert.equal(code, 1, log);
  assert.equal(report.passed, false);
  assert.equal(report.failedCheckpoint, 'salt works alerts');
  assert.deepEqual(report.errors.map(({ source, message }) => [source, message]), [['runner',
    'salt works alerts: The salt works shows an alert: The salt works could not be opened.']]);
  assert.equal(report.warmup, undefined);
});

test('a page that stops answering fails the soak at a named checkpoint instead of hanging it', async t => {
  const { code, log, report } = await soakWith(t, 'page-hang');
  assert.equal(code, 1, log);
  assert.equal(report.passed, false);
  assert.equal(report.failedCheckpoint, 'forget case 1 clues');
  assert.deepEqual(report.errors.map(({ source, message }) => [source, message]),
    [['deadline', 'forget case 1 clues did not finish within 60 s']]);
});

test('the soak presses Begin on the case 1 intro and reaches the storm', async t => {
  const { code, log, report } = await soakWith(t, 'storm-close');
  assert.equal(code, 1, log);
  assert.equal(report.passed, false);
  // The storm step passed, and the run was waiting for the investigation when its page closed.
  assert.equal(report.failedCheckpoint, 'investigation', log);
  // Closing the page can also abort a download, which the report lists beside this error.
  const stopped = report.errors.find(({ source }) => source === 'runner');
  assert.match(stopped.message, /^investigation: .*has been closed/);
});

test('a browser that starts after the launch deadline is ended, and the runner exits', async t => {
  const { code, log, dir, report } = await soakWith(t, 'slow-launch');
  assert.equal(code, 1, log);
  assert.equal(report.passed, false);
  assert.equal(report.failedCheckpoint, 'launch');
  assert.deepEqual(report.errors.map(({ source }) => source), ['runner'], log);
  assert.match(report.errors[0].message, /^launch: browserType\.launch: Timeout 60000ms exceeded\./);
  // The runner exited, so Playwright no longer waits for the browser it started.
  const pid = Number(await readFile(join(dir, 'browser.pid'), 'utf8'));
  assert.throws(() => process.kill(pid, 0), { code: 'ESRCH' });
});
