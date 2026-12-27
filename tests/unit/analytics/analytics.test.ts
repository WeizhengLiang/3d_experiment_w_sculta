import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAnalytics, type AnalyticsConfig } from '../../../src/core/analytics';
import { EventBus, type GameEvents } from '../../../src/core/events';
import { defaultSettings } from '../../../src/core/settings';
import type { GameStateId } from '../../../src/core/state';
import { game as caseGame } from '../case/game';

const site = '5f2c9a4e-0b1d-4c3e-9a7f-2d6b8e1c4f30';
const configured = { url: 'https://stats.example.test', site };

function harness(config: AnalyticsConfig, automated = false) {
  const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
  vi.stubGlobal('fetch', fetch);
  const bus = new EventBus();
  const onAny = vi.spyOn(bus, 'onAny');
  const page = Object.assign(new EventTarget(), { hidden: false, location: { hostname: 'salt.example.test' } });
  const pageListen = vi.spyOn(page, 'addEventListener');
  const clues = new Map<string, number>();
  let time = 0;
  installAnalytics(config, {
    bus, page, automated, settings: defaultSettings(), now: () => time, cluesFound: caseId => clues.get(caseId),
  });
  let state: GameStateId = 'boot';
  const game = {
    bus, page, clues, onAny, pageListen,
    wait(seconds: number) { time += seconds * 1000; },
    go(to: GameStateId) {
      bus.emit({ type: 'state:change', payload: { from: state, to } });
      state = to;
    },
    hide(hidden: boolean) {
      page.hidden = hidden;
      page.dispatchEvent(new Event('visibilitychange'));
    },
    requests: () => fetch.mock.calls.map(([url, init]) => ({ url, init })),
    sent: () => fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body))),
  };
  return game;
}

/** One whole session: start, open a case, deduce wrong then right, and change settings. */
function playSession(game: ReturnType<typeof harness>) {
  const { bus } = game;
  game.go('title');
  game.go('hub');
  game.go('caseIntro');
  bus.emit({ type: 'case:start', payload: { caseId: 'pump-house' } });
  game.go('storm');
  game.go('investigate');
  game.clues.set('pump-house', 2);
  bus.emit({ type: 'clue:found', payload: { caseId: 'pump-house', clueId: 'beam' } });
  game.go('deduce');
  bus.emit({ type: 'deduction:submit', payload: { caseId: 'pump-house', causeId: 'wind', links: [] } });
  bus.emit({ type: 'deduction:result', payload: { caseId: 'pump-house', correct: false, feedbackId: 'retry' } });
  game.clues.set('pump-house', 3);
  game.go('caseResult');
  bus.emit({ type: 'deduction:result', payload: { caseId: 'pump-house', correct: true, feedbackId: 'correct' } });
  const settings = defaultSettings();
  bus.emit({ type: 'settings:change', payload: { settings: { ...settings, textSize: 1.25 } } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('with no endpoint', () => {
  const unset: [string, AnalyticsConfig][] = [
    ['no URL and no site', {}],
    ['empty strings', { url: '', site: '' }],
    ['blank strings', { url: '  ', site: ' ' }],
    ['a site but no URL', { site }],
    ['a URL but no site', { url: configured.url }],
    ['a URL that does not parse', { url: 'stats.example.test', site }],
    ['a URL that is not HTTP', { url: 'ftp://stats.example.test', site }],
  ];
  it.each(unset)('sends no request and listens to nothing with %s', (_name, config) => {
    const game = harness(config);
    playSession(game);
    game.hide(true);
    expect(game.requests()).toEqual([]);
    expect(game.onAny).not.toHaveBeenCalled();
    expect(game.pageListen).not.toHaveBeenCalled();
  });
});

describe('in a browser under automation', () => {
  // Soak and end-to-end runs inherit the build's variables, and their play is not a player's.
  it('sends no request and listens to nothing even with an endpoint', () => {
    const game = harness(configured, true);
    playSession(game);
    game.hide(true);
    expect(game.requests()).toEqual([]);
    expect(game.onAny).not.toHaveBeenCalled();
    expect(game.pageListen).not.toHaveBeenCalled();
  });
});

describe('with an endpoint', () => {
  it('posts each event to Umami without credentials or referrer', () => {
    const game = harness(configured);
    game.go('title');
    game.go('hub');
    const [request] = game.requests();
    expect(request.url).toBe('https://stats.example.test/api/send');
    expect(request.init).toEqual({
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body: request.init.body,
    });
    expect(game.sent()).toEqual([
      { type: 'event', payload: { website: site, hostname: 'salt.example.test', url: '/', name: 'game-start' } },
    ]);
  });

  it('reads and writes no cookie or stored identifier', () => {
    const touched = vi.fn();
    const store = new Proxy({}, { get: (_target, key) => touched(key), set: (_target, key) => touched(key) });
    for (const name of ['localStorage', 'sessionStorage', 'indexedDB']) vi.stubGlobal(name, store);
    const game = harness(configured);
    Object.defineProperty(game.page, 'cookie', { get: () => touched('cookie'), set: () => touched('cookie') });
    playSession(game);
    expect(game.requests()).toHaveLength(6);
    expect(touched).not.toHaveBeenCalled();
  });

  it('keeps a path on the server URL', () => {
    for (const url of ['https://example.test/umami', 'https://example.test/umami/']) {
      const game = harness({ url, site });
      game.go('title');
      game.go('hub');
      expect(game.requests()[0].url).toBe('https://example.test/umami/api/send');
    }
  });

  it('sends only the listed events and fields over a session', () => {
    const game = harness({ url: ` ${configured.url} `, site: ` ${site} ` });
    playSession(game);
    const payload = (name: string, data?: object) =>
      ({ type: 'event', payload: { website: site, hostname: 'salt.example.test', url: '/', name, ...(data && { data }) } });
    expect(game.sent()).toEqual([
      payload('game-start'),
      payload('case-start', { case: 'pump-house' }),
      payload('deduction', { case: 'pump-house', clues: 2, result: 'wrong' }),
      payload('deduction', { case: 'pump-house', clues: 3, result: 'correct' }),
      payload('case-solved', { case: 'pump-house', seconds: 0 }),
      payload('settings-change', { setting: 'textSize' }),
    ]);
  });

  it('sends game start once, when the player leaves the title', () => {
    const game = harness(configured);
    game.go('title');
    expect(game.sent()).toEqual([]);
    game.go('hub');
    game.go('caseIntro');
    game.go('hub');
    expect(game.sent().map(body => body.payload.name)).toEqual(['game-start']);
  });

  it('sends case start once the case opens, not for a load that fails', () => {
    const game = harness(configured);
    const starts = () => game.sent().filter(body => body.payload.name === 'case-start').map(body => body.payload.data);
    game.go('title');
    game.go('hub');
    game.go('caseIntro');
    // The case flow announces the case before it loads the diorama and prepares the collapse.
    game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
    expect(starts()).toEqual([]);
    // The load fails and the player retries from the loading screen, which stays in caseIntro.
    game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
    game.go('storm');
    expect(starts()).toEqual([{ case: 'caravan' }]);
    game.go('investigate');
    game.go('pause');
    game.go('investigate');
    game.go('hub');
    // A load that fails and returns to the hub sends nothing, and leaves nothing for the next case.
    game.go('caseIntro');
    game.bus.emit({ type: 'case:start', payload: { caseId: 'pump-house' } });
    game.go('hub');
    game.go('caseIntro');
    game.go('storm');
    expect(starts()).toEqual([{ case: 'caravan' }]);
  });

  it('sends one case start when the case runtime retries a failed load', async () => {
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response('{}'));
    vi.stubGlobal('fetch', fetch);
    const { ctx, runtime, data } = caseGame();
    installAnalytics(configured, {
      bus: ctx.events, page: Object.assign(new EventTarget(), { hidden: false, location: { hostname: 'h' } }),
      automated: false, settings: defaultSettings(), cluesFound: () => undefined,
    });
    vi.spyOn(ctx.services.get('collapse'), 'prepare').mockRejectedValueOnce(new Error('track failed'));
    await expect(runtime.start(data.id)).rejects.toThrow('track failed');
    expect(ctx.state.state).toBe('caseIntro');
    await runtime.start(data.id);
    expect(ctx.state.state).toBe('storm');
    const names = fetch.mock.calls.map(([, init]) => JSON.parse(String(init.body)).payload.name);
    expect(names).toEqual(['case-start']);
  });

  it('times a solved case by its visible, unpaused play', () => {
    const game = harness(configured);
    game.go('title');
    game.go('hub');
    game.go('caseIntro');
    game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
    game.wait(5); // Loading the case is not play.
    game.go('storm');
    game.wait(30);
    game.go('investigate');
    game.wait(100);
    game.go('pause');
    game.wait(50); // Paused.
    game.go('investigate');
    game.wait(20);
    game.hide(true);
    game.wait(1000); // Hidden tab.
    game.hide(false);
    game.wait(10);
    game.go('deduce');
    game.wait(15.4);
    game.bus.emit({ type: 'deduction:result', payload: { caseId: 'caravan', correct: false, feedbackId: 'retry' } });
    game.go('investigate');
    game.wait(5);
    game.go('deduce');
    game.wait(3);
    game.go('caseResult');
    game.wait(60); // The result screen is after the solve.
    game.bus.emit({ type: 'deduction:result', payload: { caseId: 'caravan', correct: true, feedbackId: 'correct' } });
    const solved = game.sent().filter(body => body.payload.name === 'case-solved');
    expect(solved).toEqual([expect.objectContaining({
      payload: expect.objectContaining({ data: { case: 'caravan', seconds: 183 } }),
    })]);
  });

  describe('leaves time in Settings out of a solved case', () => {
    type Game = ReturnType<typeof harness>;
    type Panel = GameEvents['ui:panel']['panel'];
    const show = (game: Game, panel: Panel) => game.bus.emit({ type: 'ui:panel', payload: { panel } });

    /** Solve a case with 10 seconds of play, and whatever `visit` adds in the investigation. */
    function solve(visit: (game: Game) => void) {
      const game = harness(configured);
      show(game, null); // The overlay reports its panel when it mounts.
      game.go('title');
      game.go('hub');
      game.go('caseIntro');
      game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
      game.go('storm');
      game.wait(2);
      game.go('investigate');
      game.wait(3);
      visit(game);
      game.wait(4);
      game.go('deduce');
      show(game, 'board');
      game.wait(1);
      game.go('caseResult');
      game.bus.emit({ type: 'deduction:result', payload: { caseId: 'caravan', correct: true, feedbackId: 'correct' } });
      show(game, null);
      return game.sent().filter(body => body.payload.name === 'case-solved').map(body => body.payload.data);
    }

    // The overlay's events on each route. Only Pause changes the game state: a notebook or a
    // dialogue, and Settings over them, stay in the investigation.
    const routes: [string, (game: Game, inSettings: () => void) => void][] = [
      ['the notebook', (game, inSettings) => {
        show(game, 'notebook');
        show(game, 'settings');
        inSettings();
        show(game, 'notebook');
        show(game, null);
      }],
      ['a dialogue', (game, inSettings) => {
        show(game, 'dialogue');
        show(game, 'settings');
        inSettings();
        show(game, 'dialogue');
        show(game, null);
      }],
      ['Pause', (game, inSettings) => {
        game.go('pause');
        show(game, 'pause');
        show(game, 'settings');
        inSettings();
        show(game, 'pause');
        game.go('investigate');
        show(game, null);
      }],
    ];

    it.each(routes)('opened from %s', (_name, route) => {
      expect(solve(game => route(game, () => game.wait(120)))).toEqual([{ case: 'caravan', seconds: 10 }]);
    });

    it.each(routes)('opened from %s, when the tab hides and shows again meanwhile', (_name, route) => {
      expect(solve(game => route(game, () => {
        game.wait(20);
        game.hide(true);
        game.wait(60);
        game.hide(false);
        game.wait(40);
      }))).toEqual([{ case: 'caravan', seconds: 10 }]);
    });

    it('but counts time in the notebook and a dialogue', () => {
      expect(solve(game => {
        for (const panel of ['notebook', 'dialogue'] as const) {
          show(game, panel);
          game.wait(5);
          show(game, 'settings');
          game.wait(120);
          show(game, panel);
          game.wait(5);
          show(game, null);
        }
      })).toEqual([{ case: 'caravan', seconds: 30 }]);
    });

    it('when Settings stays open from the title until the storm', () => {
      const game = harness(configured);
      game.go('title');
      show(game, 'settings');
      game.go('hub');
      game.go('caseIntro');
      game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
      game.go('storm');
      game.go('pause'); // The overlay holds the storm until Settings closes.
      game.wait(120);
      game.go('storm');
      show(game, null);
      game.wait(6);
      game.go('investigate');
      game.go('deduce');
      game.wait(4);
      game.go('caseResult');
      game.bus.emit({ type: 'deduction:result', payload: { caseId: 'caravan', correct: true, feedbackId: 'correct' } });
      expect(game.sent().at(-1).payload.data).toEqual({ case: 'caravan', seconds: 10 });
    });
  });

  it('starts the timer again when the case opens again', () => {
    const game = harness(configured);
    game.go('title');
    game.go('hub');
    for (const seconds of [40, 25]) {
      game.go('caseIntro');
      game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
      game.go('storm');
      game.go('investigate');
      game.go('deduce');
      game.wait(seconds);
      game.go('caseResult');
      game.bus.emit({ type: 'deduction:result', payload: { caseId: 'caravan', correct: true, feedbackId: 'correct' } });
      game.go('hub');
    }
    expect(game.sent().filter(body => body.payload.name === 'case-solved').map(body => body.payload.data.seconds))
      .toEqual([40, 25]);
  });

  it('leaves out the clue count when the case runtime has none', () => {
    const game = harness(configured);
    game.bus.emit({ type: 'deduction:result', payload: { caseId: 'unknown', correct: false, feedbackId: '' } });
    expect(game.sent().map(body => body.payload.data)).toEqual([{ case: 'unknown', result: 'wrong' }]);
  });

  it('names changed settings once a session and never their values', () => {
    const game = harness(configured);
    const base = defaultSettings();
    const change = (settings: typeof base) => game.bus.emit({ type: 'settings:change', payload: { settings } });
    change(base); // Nothing changed.
    // A volume slider emits a change for every step of a drag.
    for (const music of [0.9, 0.8, 0.7]) change({ ...base, volumes: { ...base.volumes, music } });
    const after = { ...base, volumes: { ...base.volumes, music: 0.7 } };
    change({ ...after, language: base.language === 'en' ? 'zh-Hans' : 'en', reducedMotion: true });
    change({ ...after, keyBindings: { interact: 'KeyF' }, qualityTierOverride: 'webgl2' });
    change({ ...after, reducedMotion: false });
    const sent = game.sent();
    expect(sent.map(body => body.payload.data)).toEqual([
      { setting: 'volumes.music' },
      { setting: 'language' },
      { setting: 'reducedMotion' },
      { setting: 'qualityTierOverride' },
      { setting: 'keyBindings' },
    ]);
    expect(JSON.stringify(sent)).not.toMatch(/KeyF|interact|webgl2|zh-Hans|0\.7/);
  });

  it('stops after 200 events in a session', () => {
    const game = harness(configured);
    for (let i = 0; i < 250; i++) {
      game.bus.emit({ type: 'deduction:result', payload: { caseId: 'pump-house', correct: false, feedbackId: 'retry' } });
    }
    expect(game.requests()).toHaveLength(200);
  });

  it('ignores a failed or refused request', async () => {
    const game = harness(configured);
    const fetch = vi.fn().mockRejectedValueOnce(new TypeError('offline')).mockImplementationOnce(() => {
      throw new TypeError('blocked');
    });
    vi.stubGlobal('fetch', fetch);
    game.go('title');
    expect(() => game.go('hub')).not.toThrow();
    game.go('caseIntro');
    game.bus.emit({ type: 'case:start', payload: { caseId: 'caravan' } });
    expect(() => game.go('storm')).not.toThrow();
    await new Promise(resolve => setTimeout(resolve));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});
