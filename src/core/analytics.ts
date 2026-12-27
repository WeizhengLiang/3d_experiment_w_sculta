import type { EventBus, GameEvents } from './events';
import { settingsSchema, type Settings } from './settings';
import type { GameStateId } from './state';

/**
 * Play analytics for a self-hosted Umami server. Analytics is off unless the build sets both
 * VITE_ANALYTICS_URL (the server's base URL) and VITE_ANALYTICS_SITE (its website ID),
 * and it stays off in a browser under automation.
 * Keep the events and their fields in sync with docs/legal/privacy.md.
 */
export type AnalyticsConfig = { url?: string; site?: string };

type Page = Pick<EventTarget, 'addEventListener'> & {
  readonly hidden: boolean;
  readonly location: { readonly hostname: string };
};

export type AnalyticsGame = {
  bus: EventBus;
  /** The document: its visibility pauses play time, and its host name labels the events. */
  page: Page;
  /**
   * The browser reports automation (navigator.webdriver). Soak and end-to-end builds inherit the
   * analytics variables from the environment, and their play must not reach the owner's server.
   */
  automated: boolean;
  /** The settings when analytics starts, so that a change can name what differs. */
  settings: Settings;
  /** How many clues the player has found in the open case. */
  cluesFound(caseId: string): number | undefined;
  now?: () => number;
};

// A fault that repeats an event cannot flood the server.
const maxEvents = 200;
// Play time counts in these states while the page is visible and Settings is closed.
// Loading, pause and results do not count.
const playStates: ReadonlySet<GameStateId> = new Set(['storm', 'investigate', 'deduce']);

function sendUrl(url?: string): string | undefined {
  try {
    const base = new URL(url?.trim() ?? '');
    if (base.protocol !== 'https:' && base.protocol !== 'http:') return undefined;
    base.pathname = base.pathname.replace(/\/*$/, '/');
    return new URL('api/send', base).href;
  } catch {
    return undefined;
  }
}

/** Setting names that differ, from the schema's fixed list. Key bindings count as one setting. */
function changedSettings(before: Settings, after: Settings): string[] {
  const names: string[] = [];
  for (const key of Object.keys(settingsSchema.shape) as (keyof Settings)[]) {
    if (key === 'volumes') {
      for (const bus of Object.keys(settingsSchema.shape.volumes.shape) as (keyof Settings['volumes'])[]) {
        if (before.volumes[bus] !== after.volumes[bus]) names.push(`volumes.${bus}`);
      }
    } else if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
      names.push(key);
    }
  }
  return names;
}

export function installAnalytics(config: AnalyticsConfig, game: AnalyticsGame) {
  const target = sendUrl(config.url);
  const website = config.site?.trim();
  if (!target || !website || game.automated) return;
  const { bus, page, cluesFound, now = () => performance.now() } = game;
  let sent = 0;

  const send = (name: string, data?: Record<string, string | number>) => {
    if (sent >= maxEvents) return;
    sent++;
    // These fields are all the game sends. No cookie, stored ID, referrer or device detail goes with them.
    const payload = { website, hostname: page.location.hostname, url: '/', name, ...(data && { data }) };
    try {
      fetch(target, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true,
        body: JSON.stringify({ type: 'event', payload }),
      }).catch(() => { /* A lost event must not disturb play. */ });
    } catch { /* A blocked request is a lost event. */ }
  };

  let state: GameStateId | undefined;
  // Settings can open over the notebook or a dialogue without a state change, so its panel stops the timer.
  let panel: GameEvents['ui:panel']['panel'] = null;
  // The case flow announces a case before it loads, and a failed load can be retried. A case
  // counts as open only when its storm begins.
  let opening: string | undefined;
  let open: { caseId: string; ms: number; since?: number } | undefined;
  // Add the running play time to the open case, then keep the timer running only during play.
  function lap() {
    if (!open) return;
    const time = now();
    if (open.since !== undefined) open.ms += time - open.since;
    const playing = state && playStates.has(state) && panel !== 'settings' && !page.hidden;
    open.since = playing ? time : undefined;
  }
  page.addEventListener('visibilitychange', lap);
  bus.on('ui:panel', change => {
    panel = change.panel;
    lap();
  });

  bus.on('state:change', ({ from, to }) => {
    state = to;
    lap();
    // The title opens once a page load, so this is the start of the session's play.
    if (from === 'title' && to === 'hub') send('game-start');
    if (from !== 'caseIntro') return;
    if (to === 'storm' && opening !== undefined) {
      open = { caseId: opening, ms: 0 };
      lap();
      send('case-start', { case: opening });
    }
    opening = undefined;
  });
  bus.on('case:start', ({ caseId }) => {
    opening = caseId;
  });
  bus.on('deduction:result', ({ caseId, correct }) => {
    const clues = cluesFound(caseId);
    send('deduction', { case: caseId, ...(clues !== undefined && { clues }), result: correct ? 'correct' : 'wrong' });
    if (!correct || open?.caseId !== caseId) return;
    lap();
    send('case-solved', { case: caseId, seconds: Math.round(open.ms / 1000) });
    open = undefined;
  });

  // A slider sends a change for every step of a drag, so each setting is named once a session.
  let settings = game.settings;
  const named = new Set<string>();
  bus.on('settings:change', change => {
    for (const name of changedSettings(settings, change.settings)) {
      if (named.has(name)) continue;
      named.add(name);
      send('settings-change', { setting: name });
    }
    settings = change.settings;
  });
}
