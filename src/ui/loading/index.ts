import type { GameContext } from '../../core/system';
import type { GameStateId } from '../../core/state';
import { preloadCase, type AssetProgress } from '../../scene/preload';
import './loading.css';

const caseIds = import.meta.glob<string>('/content/cases/**/*.json', { eager: true, import: 'id' });
const orderedIds = Object.keys(caseIds).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  .map(path => caseIds[path]);

function nextUnsolvedCase(save: GameContext['save']) {
  const { casesSolved } = save.load().save;
  return orderedIds.find(id => !casesSolved.includes(id));
}

/** Mount beside the UI system's Preact root. Returns its teardown function. */
export function installLoading(
  { events, renderer, uiRoot, save }: Pick<GameContext, 'events' | 'renderer' | 'uiRoot' | 'save'>,
  nextCase = () => nextUnsolvedCase(save),
) {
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

  function finishAfterDraw() {
    const before = renderer.info.render.calls;
    function afterDraw() {
      if (renderer.info.render.calls === before) {
        frame = requestAnimationFrame(afterDraw);
        return;
      }
      bar.value = 100;
      caption.textContent = 'Ready';
      count.textContent = '100%';
      frame = requestAnimationFrame(() => { screen.hidden = true; });
    }
    frame = requestAnimationFrame(afterDraw);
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
      if (state === 'storm') finishAfterDraw();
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
    if (to === 'hub') {
      screen.hidden = true;
      warm(nextCase());
    } else if (to === 'caseIntro') {
      showCase();
    } else if (from === 'caseIntro' && to === 'storm') {
      if (received) finishAfterDraw();
    } else if (to === 'title') {
      finishAfterDraw();
    } else {
      screen.hidden = true;
    }
  });
  const offStart = events.on('case:start', ({ caseId }) => {
    warm(caseId);
    showCase();
  });
  return () => {
    offState();
    offStart();
    cancelAnimationFrame(frame);
    active?.request.abort();
    screen.remove();
  };
}
