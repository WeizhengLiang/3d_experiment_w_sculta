import type { GameContext } from '../../core/system';
import type { GameStateId } from '../../core/state';
import firstCase from '../../../content/cases/case1.json';
import { preloadCase, type AssetProgress } from '../../scene/preload';
import './loading.css';

/** Mount beside the UI system's Preact root. Returns its teardown function. */
export function installLoading({ events, renderer, uiRoot }: Pick<GameContext, 'events' | 'renderer' | 'uiRoot'>,
  nextCase = () => firstCase.id) {
  const screen = document.createElement('aside');
  screen.className = 'salt-loading';
  const caption = document.createElement('div');
  const bar = document.createElement('progress');
  bar.max = 100;
  bar.setAttribute('aria-label', 'Loading progress');
  const count = document.createElement('span');
  screen.append(caption, bar, count);
  uiRoot.after(screen);

  let state: GameStateId = 'boot';
  let bytes: AssetProgress = { loaded: 0 };
  let received = false;
  let active: { id: string; request: AbortController } | undefined;
  let frame = 0;

  function show(label: string) {
    screen.hidden = false;
    caption.textContent = label;
    count.textContent = bytes.loaded.toLocaleString() + ' bytes';
    if (bytes.total) {
      const percent = Math.min(99, Math.floor(100 * bytes.loaded / bytes.total));
      bar.value = percent;
      count.textContent += ` · ${percent}%`;
    } else {
      bar.removeAttribute('value');
    }
  }

  // Boot has no asset manifest. Report completed local resources without
  // guessing a denominator while the title is being prepared.
  function titleBytes() {
    if (state !== 'boot' && state !== 'title') return;
    bytes.loaded = performance.getEntriesByType('navigation').concat(performance.getEntriesByType('resource'))
      .reduce((sum, entry) => sum + (entry instanceof PerformanceResourceTiming &&
        new URL(entry.name).origin === location.origin ? entry.decodedBodySize : 0), 0);
    show('Loading title…');
  }
  const boot = new PerformanceObserver(titleBytes);
  boot.observe({ type: 'resource', buffered: true });
  titleBytes();

  function warm(id: string) {
    if (active?.id === id) return;
    active?.request.abort();
    const request = new AbortController();
    active = { id, request };
    received = false;
    bytes = { loaded: 0 };
    void preloadCase(id, request.signal, update => {
      if (request.signal.aborted) return;
      bytes = update;
      if (state === 'caseIntro') show('Loading case…');
    }).then(() => {
      if (request.signal.aborted) return;
      received = true;
      if (state === 'caseIntro') show('Preparing the scene…');
    }).catch(() => {
      if (request.signal.aborted) return;
      request.abort();
      active = undefined;
      // The foreground loader owns its error message and retry action.
      if (state === 'caseIntro') screen.hidden = true;
    });
  }

  function finishAfterDraw() {
    const before = renderer.info.render.calls;
    function afterDraw() {
      if (renderer.info.render.calls === before) {
        frame = requestAnimationFrame(afterDraw);
        return;
      }
      boot.disconnect();
      bar.value = 100;
      caption.textContent = 'Ready';
      count.textContent = '100%';
      frame = requestAnimationFrame(() => { screen.hidden = true; });
    }
    frame = requestAnimationFrame(afterDraw);
  }

  const offState = events.on('state:change', ({ from, to }) => {
    state = to;
    cancelAnimationFrame(frame);
    if (to === 'hub') {
      boot.disconnect();
      screen.hidden = true;
      warm(nextCase());
    } else if (to === 'caseIntro') {
      show(received ? 'Preparing the scene…' : 'Loading case…');
    } else if (to === 'title' || (from === 'caseIntro' && to === 'storm')) {
      finishAfterDraw();
    } else {
      screen.hidden = true;
    }
  });
  const offStart = events.on('case:start', ({ caseId }) => {
    warm(caseId);
    show(received ? 'Preparing the scene…' : 'Loading case…');
  });
  return () => {
    offState();
    offStart();
    boot.disconnect();
    cancelAnimationFrame(frame);
    active?.request.abort();
    screen.remove();
  };
}
