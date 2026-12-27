import type { GameContext } from '../../core/system';
import type { GameStateId } from '../../core/state';
import { preloadCase, type AssetProgress } from '../../scene/preload';
import { loadSettings } from '../../core/settings';
import { format, number, uiStrings } from '../../i18n';
import { byteCount } from './format';
import './loading.css';

export function installLoading({ events, uiRoot }: Pick<GameContext, 'events' | 'uiRoot'>) {
  let language = loadSettings().language;
  let ui = uiStrings(language);
  const percent = (n: number) => number(n, language, { style: 'percent' });
  const screen = document.createElement('aside');
  screen.className = 'salt-loading';
  const caption = document.createElement('div');
  const bar = document.createElement('progress');
  bar.max = 100;
  bar.setAttribute('aria-label', ui.progress);
  const count = document.createElement('span');
  screen.append(caption, bar, count);
  uiRoot.after(screen);
  // Paint the boot caption while the renderer and selected catalog load.
  caption.textContent = ui.prepareTitle;
  // Include the entry bundle as well as the title assets that finish after UI startup.
  let titleBytes = 0;
  const titleResources = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      if (entry instanceof PerformanceResourceTiming && new URL(entry.name).origin === location.origin) {
        titleBytes += entry.encodedBodySize;
      }
    }
    count.textContent = byteCount(language, titleBytes);
  });
  titleResources.observe({ type: 'resource', buffered: true });

  let state: GameStateId = 'boot';
  let bytes: AssetProgress = { loaded: 0 };
  let received = false;
  // The player reads a ready intro. Downloads that arrive late stay quiet.
  let introReady = false;
  let active: { id: string; request: AbortController } | undefined;
  let frame = 0;

  function showCase() {
    if (introReady) return;
    screen.hidden = false;
    caption.textContent = received ? ui.prepareScene : ui.loadCase;
    count.textContent = byteCount(language, bytes.loaded);
    if (received) {
      bar.value = 99;
      count.textContent = format(ui.almostReady, { bytes: count.textContent, percent: percent(0.99) });
    } else if (bytes.total && bytes.loaded < bytes.total) {
      bar.value = 100 * bytes.loaded / bytes.total;
      count.textContent = byteCount(language, bytes.loaded, bytes.total);
    } else {
      bar.removeAttribute('value');
    }
  }

  function frameDrawn() {
    if (bar.value === 100) return;
    if (state !== 'title' && !(state === 'storm' && received)) return;
    titleResources.disconnect();
    bar.value = 100;
    caption.textContent = ui.ready;
    count.textContent = percent(1);
    performance.mark('drawn-' + state);
    frame = requestAnimationFrame(() => { screen.hidden = true; });
  }

  function warm(id: string | undefined) {
    if (active?.id === id) return;
    active?.request.abort();
    active = undefined;
    received = false;
    bytes = { loaded: 0 };
    if (!id) return;
    const request = new AbortController();
    active = { id, request };
    void preloadCase(id, request.signal, update => {
      if (request.signal.aborted) return;
      bytes = update;
      if (state === 'caseIntro' || state === 'storm') showCase();
    }).then(() => {
      if (request.signal.aborted) return;
      received = true;
      if (state === 'caseIntro' || state === 'storm') showCase();
    }).catch(() => {
      if (request.signal.aborted) return;
      request.abort();
      active = undefined;
      // The foreground loader owns its error message and retry action.
      if (state === 'caseIntro' || state === 'storm') screen.hidden = true;
    });
  }

  const offSettings = events.on('settings:change', ({ settings }) => {
    language = settings.language;
    ui = uiStrings(language);
    bar.setAttribute('aria-label', ui.progress);
    if (bar.value === 100) {
      caption.textContent = ui.ready;
      count.textContent = percent(1);
    } else if (state === 'boot' || state === 'title') {
      caption.textContent = ui.prepareTitle;
      count.textContent = byteCount(language, titleBytes);
    } else if (!screen.hidden) showCase();
  });
  const offState = events.on('state:change', ({ from, to }) => {
    state = to;
    cancelAnimationFrame(frame);
    if (from === 'title') titleResources.disconnect();
    if (to === 'caseIntro') {
      introReady = false;
      showCase();
    } else if (to !== 'title' && !(from === 'caseIntro' && to === 'storm')) {
      screen.hidden = true;
    }
  });
  const offStart = events.on('case:start', ({ caseId }) => {
    warm(caseId);
    showCase();
  });
  return {
    warm, frameDrawn,
    visible: () => !screen.hidden,
    /** The case is loaded and its intro waits for the player. */
    caseReady() {
      introReady = true;
      screen.hidden = true;
    },
    dismiss() {
      titleResources.disconnect();
      warm(undefined);
      screen.hidden = true;
    },
    dispose() {
      offSettings();
      offState();
      offStart();
      titleResources.disconnect();
      cancelAnimationFrame(frame);
      active?.request.abort();
      screen.remove();
    },
  };
}
