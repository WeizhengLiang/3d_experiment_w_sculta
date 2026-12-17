import type { GameContext } from '../../core/system';
import type { GameStateId } from '../../core/state';
import { preloadCase, type AssetProgress } from '../../scene/preload';
import './loading.css';

export function installLoading({ events, uiRoot }: Pick<GameContext, 'events' | 'uiRoot'>) {
  const screen = document.createElement('aside');
  screen.className = 'salt-loading';
  const caption = document.createElement('div');
  const bar = document.createElement('progress');
  bar.max = 100;
  bar.setAttribute('aria-label', 'Loading progress');
  const count = document.createElement('span');
  screen.append(caption, bar, count);
  uiRoot.after(screen);
  // This hook runs after the entry bundle and renderer have loaded.
  caption.textContent = 'Preparing the title…';
  // Include the entry bundle as well as the title assets that finish after UI startup.
  let titleBytes = 0;
  const titleResources = new PerformanceObserver(list => {
    for (const entry of list.getEntries()) {
      if (entry instanceof PerformanceResourceTiming && new URL(entry.name).origin === location.origin) {
        titleBytes += entry.encodedBodySize;
      }
    }
    count.textContent = titleBytes.toLocaleString() + ' bytes';
  });
  titleResources.observe({ type: 'resource', buffered: true });

  let state: GameStateId = 'boot';
  let bytes: AssetProgress = { loaded: 0 };
  let received = false;
  let active: { id: string; request: AbortController } | undefined;
  let frame = 0;

  function showCase() {
    screen.hidden = false;
    caption.textContent = received ? 'Preparing the scene…' : 'Loading case…';
    count.textContent = bytes.loaded.toLocaleString() + ' bytes';
    if (received) {
      bar.value = 99;
      count.textContent += ' · 99%';
    } else if (bytes.total && bytes.loaded < bytes.total) {
      bar.value = 100 * bytes.loaded / bytes.total;
      count.textContent = `${bytes.loaded.toLocaleString()} / ${bytes.total.toLocaleString()} bytes`;
    } else {
      bar.removeAttribute('value');
    }
  }

  function frameDrawn() {
    if (screen.hidden || bar.value === 100) return;
    if (state !== 'title' && !(state === 'storm' && received)) return;
    titleResources.disconnect();
    bar.value = 100;
    caption.textContent = 'Ready';
    count.textContent = '100%';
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

  const offState = events.on('state:change', ({ from, to }) => {
    state = to;
    cancelAnimationFrame(frame);
    if (from === 'title') titleResources.disconnect();
    if (to === 'caseIntro') {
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
    dismiss() {
      titleResources.disconnect();
      warm(undefined);
      screen.hidden = true;
    },
    dispose() {
      offState();
      offStart();
      titleResources.disconnect();
      cancelAnimationFrame(frame);
      active?.request.abort();
      screen.remove();
    },
  };
}
