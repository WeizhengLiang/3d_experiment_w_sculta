import type { GameStateId } from './state';

type ErrorKind = 'error' | 'unhandledrejection' | 'startup' | 'hang' | 'contextlost';
const crashKey = 'salt.lastCrash';
// A fault in the frame loop repeats every frame. Each distinct fault is reported once,
// only the first few go to the server, and the session keeps a bounded list of them.
const maxRemoteReports = 10;
const maxDistinctReports = 100;
let crashMarked = false;

export function takeCrashNote(): boolean {
  try {
    const crashed = localStorage.getItem(crashKey) === '1';
    if (crashed) localStorage.removeItem(crashKey);
    return crashed;
  } catch {
    return false;
  }
}

function markCrash() {
  if (crashMarked) return;
  crashMarked = true;
  try { localStorage.setItem(crashKey, '1'); } catch { /* Storage can be disabled. */ }
}

/** The session kept running after an error, so the next load needs no crash note. */
export function clearCrashNote() {
  crashMarked = false;
  try { localStorage.removeItem(crashKey); } catch { /* Storage can be disabled. */ }
}

async function openReporter(dsn: string) {
  const { BrowserClient, defaultStackParser, makeFetchTransport } = await import('@sentry/browser');
  const client = new BrowserClient({
    dsn, integrations: [], stackParser: defaultStackParser, transport: makeFetchTransport,
    sendClientReports: false, dataCollection: { userInfo: false },
    transportOptions: { fetchOptions: { credentials: 'omit', referrerPolicy: 'no-referrer' } },
    // Keep the wire fields in sync with docs/legal/privacy.md.
    beforeSend: ({ type, event_id, timestamp, release, tags, exception, platform, level }) =>
      ({ type, event_id, timestamp, release, tags, exception, platform, level }),
  });
  client.init();
  return { client, defaultStackParser };
}

// V8 frames start with "at"; Firefox and Safari frames end with "@url:line:column".
const stackFrame = /^\s*at\s|@.*:\d+:\d+$/;

/** The first stack frame names the call site, or is empty when the cause has no stack. */
function firstFrame(cause: unknown): string {
  try {
    const stack = cause instanceof Error ? cause.stack : undefined;
    return stack?.split('\n').find(line => stackFrame.test(line))?.trim() ?? '';
  } catch {
    return '';
  }
}

export function installErrorReporter(build: string, getState: () => GameStateId, dsn?: string) {
  const remote = dsn?.trim() ? openReporter(dsn.trim()).catch(() => undefined) : undefined;
  const reported = new Set<string>();
  let remoteReports = 0;

  function report(kind: ErrorKind, cause: unknown) {
    if (kind !== 'hang') markCrash();
    const name = cause instanceof Error ? cause.name : kind === 'unhandledrejection' ? 'UnhandledRejection' : 'Error';
    const message = cause instanceof Error ? cause.message :
      typeof cause === 'object' && cause !== null ? 'Non-Error object' : String(cause);
    const state = getState();
    // One fault keeps one key on every frame it repeats. The same message from another
    // call site, or in another state, is another fault.
    const key = JSON.stringify([kind, name, message, state, firstFrame(cause)]);
    if (reported.has(key) || reported.size >= maxDistinctReports) return;
    reported.add(key);
    console.error('[game-error]', build, state, kind, name, message);
    if (!remote || remoteReports >= maxRemoteReports) return;
    remoteReports++;
    void remote.then(sdk => {
      if (!sdk) return;
      const frames = cause instanceof Error && cause.stack ? sdk.defaultStackParser(cause.stack).map(frame => ({
        function: frame.function, lineno: frame.lineno, colno: frame.colno,
        filename: frame.filename?.split(/[?#]/, 1)[0].split('/').pop(),
      })) : [];
      sdk.client.captureEvent({
        level: 'error', release: build, tags: { kind, state },
        exception: { values: [{ type: name, value: message, stacktrace: frames.length ? { frames } : undefined }] },
      });
    }).catch(() => { /* A transport failure must not trigger another report. */ });
  }

  window.addEventListener('error', event => report('error', event.error ?? event.message));
  window.addEventListener('unhandledrejection', event => report('unhandledrejection', event.reason));
  return report;
}

// Frames and the independent timer share one deadline so a stalled loop is counted once.
export class FrameWatchdog {
  private lastFrame?: number;
  private reported = false;
  private readonly onHang: (gapMs: number) => void;

  constructor(onHang: (gapMs: number) => void) { this.onHang = onHang; }

  watching() { return this.lastFrame !== undefined; }

  reset(now?: number) {
    this.lastFrame = now;
    this.reported = false;
  }

  check(now: number) {
    if (this.lastFrame === undefined || this.reported) return;
    const gap = now - this.lastFrame;
    if (gap > 10_000) {
      this.reported = true;
      this.onHang(gap);
    }
  }

  frame(now: number) {
    if (this.lastFrame === undefined) return;
    this.check(now);
    this.reset(now);
  }
}
