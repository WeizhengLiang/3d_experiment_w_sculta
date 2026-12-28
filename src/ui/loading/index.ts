import type { GameContext } from '../../core/system';
import type { GameStateId } from '../../core/state';
import { preloadCase, type AssetProgress } from '../../scene/preload';
import { loadSettings } from '../../core/settings';
import { format, number, uiStrings } from '../../i18n';
import { byteCount } from './format';
import './loading.css';

// The renderer can compile the shaders of a new diorama for seconds after its files have arrived.
const firstFrames = 2;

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
  // The case has loaded, so the screen waits only for the renderer: for the first frames of the
  // scene, then for the first storm frame. Downloads that arrive later stay quiet.
  let loaded = false;
  let framesToDraw = 0;
  let active: { id: string; request: AbortController } | undefined;
  let frame = 0;
  const hideListeners = new Set<() => void>();

  function hide() {
    if (screen.hidden) return;
    screen.hidden = true;
    for (const listener of hideListeners) listener();
  }
  // The drawn frame is on show before the screen leaves it.
  function hideNextFrame() {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      hide();
    });
  }

  function showCase() {
    const ready = received || loaded;
    screen.hidden = false;
    caption.textContent = ready ? ui.prepareScene : ui.loadCase;
    count.textContent = byteCount(language, bytes.loaded);
    if (ready) {
      bar.value = 99;
      count.textContent = format(ui.almostReady, { bytes: count.textContent, percent: percent(0.99) });
    } else if (bytes.total && bytes.loaded < bytes.total) {
      bar.value = 100 * bytes.loaded / bytes.total;
      count.textContent = byteCount(language, bytes.loaded, bytes.total);
    } else {
      bar.removeAttribute('value');
    }
  }

  const downloading = () => !loaded && (state === 'caseIntro' || state === 'storm');

  function frameDrawn() {
    if (loaded && !screen.hidden) {
      framesToDraw--;
      if (framesToDraw <= 0) hideNextFrame();
    }
    if (bar.value === 100) return;
    if (state !== 'title' && !(state === 'storm' && received)) return;
    titleResources.disconnect();
    bar.value = 100;
    caption.textContent = ui.ready;
    count.textContent = percent(1);
    performance.mark('drawn-' + state);
    hideNextFrame();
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
      if (downloading()) showCase();
    }).then(() => {
      if (request.signal.aborted) return;
      received = true;
      if (downloading()) showCase();
    }).catch(() => {
      if (request.signal.aborted) return;
      request.abort();
      active = undefined;
      // The case makes its own requests, which can still succeed, so the screen stays. It closes
      // after caseReady(), or through dismiss() when the case fails to open.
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
    frame = 0;
    if (from === 'title') titleResources.disconnect();
    if (to === 'caseIntro') {
      loaded = false;
      showCase();
    } else if (from === 'caseIntro' && to === 'storm') {
      if (loaded) {
        framesToDraw = 1;
        showCase();
      }
    } else if (to !== 'title' && !(loaded && (to === 'pause' || to === 'storm'))) {
      // Settings can hold a new storm in pause. The screen stays until a frame is drawn, there or
      // back in the storm.
      hide();
    }
  });
  const offStart = events.on('case:start', ({ caseId }) => {
    warm(caseId);
    showCase();
  });
  return {
    warm, frameDrawn,
    visible: () => !screen.hidden,
    onHide(listener: () => void) {
      hideListeners.add(listener);
      return () => { hideListeners.delete(listener); };
    },
    /**
     * The case has loaded. The screen stays until its first frames are drawn and the browser asks
     * for one more. It returns when the storm starts, until the first frame of that is drawn.
     */
    caseReady() {
      loaded = true;
      framesToDraw = firstFrames;
      showCase();
    },
    dismiss() {
      titleResources.disconnect();
      warm(undefined);
      hide();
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
