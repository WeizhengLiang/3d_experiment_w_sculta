import { Vector2 } from 'three/webgpu';
import type { GameContext, GameSystem } from '../core/system';
import { rigFor } from '../scene/camera-rig';
import { contentStrings, prepareContent } from '../i18n/content';
import { Picking } from './picking';

function listen(ctx: GameContext) {
  const canvas = ctx.renderer.domElement;
  const originalTabIndex = canvas.getAttribute('tabindex');
  const status = document.createElement('span');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  status.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap';
  canvas.after(status);
  let language = ctx.settings.load().language;
  let announced = '';
  function announce(id: string) {
    announced = id;
    const name = contentStrings(language)[id] ?? '';
    if (status.textContent !== name) status.textContent = name;
  }
  const offSettings = ctx.events.on('settings:change', ({ settings }) => {
    language = settings.language;
    announce(announced);
  });
  const picking = new Picking(ctx, announce, enabled => { canvas.tabIndex = enabled ? 0 : -1; });
  ctx.services.provide('picking', picking);
  const rig = rigFor(ctx.camera);
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const ndc = new Vector2();
  let panelOpen = false;
  let pointerActive = false;
  let press: { id: number; x: number; y: number } | undefined;
  let dragged = false;
  let previousUI: HTMLElement | null = null;

  function point(event: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    ndc.set(2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height);
    pointerActive = true;
    picking.pointAt(ndc);
  }
  function leave() {
    pointerActive = false;
    picking.hover(null);
  }
  const offPanel = ctx.events.on('ui:panel', ({ panel }) => {
    panelOpen = panel !== null;
    if (panelOpen) leave();
  });

  canvas.addEventListener('pointerdown', event => {
    if (!rig.configured || panelOpen || event.button !== 0 || !event.isPrimary) return;
    press = { id: event.pointerId, x: event.clientX, y: event.clientY };
    dragged = false;
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (!rig.configured || panelOpen || !event.isPrimary) return;
    if (press && event.pointerId === press.id) {
      const dx = event.clientX - press.x;
      const dy = event.clientY - press.y;
      if (!dragged && Math.hypot(dx, dy) < 4) return;
      if (!dragged) {
        canvas.setPointerCapture(press.id);
        leave();
      }
      dragged = true;
      rig.orbit(-dx * 0.3, dy * 0.3);
      press.x = event.clientX;
      press.y = event.clientY;
    } else point(event);
  }, options);
  window.addEventListener('pointerup', event => {
    if (event.pointerId === press?.id) press = undefined;
  }, options);
  canvas.addEventListener('pointercancel', () => { press = undefined; leave(); }, options);
  canvas.addEventListener('pointerleave', leave, options);
  canvas.addEventListener('click', event => {
    if (panelOpen || dragged || event.button !== 0) return;
    point(event);
    picking.select();
  }, options);
  canvas.addEventListener('wheel', event => {
    if (panelOpen || event.ctrlKey || !rig.configured) return;
    event.preventDefault();
    rig.zoom(event.deltaY > 0 ? 1.1 : 1 / 1.1);
  }, { ...options, passive: false });
  canvas.addEventListener('focus', event => {
    const from = event.relatedTarget;
    previousUI = from instanceof HTMLElement && ctx.uiRoot.contains(from) ? from : null;
    if (!rig.configured || panelOpen || press) return;
    leave();
    const backwards = from instanceof Node && Boolean(canvas.compareDocumentPosition(from) & Node.DOCUMENT_POSITION_FOLLOWING);
    picking.cycle(backwards);
  }, options);
  canvas.addEventListener('blur', leave, options);

  function focusUI() {
    previousUI?.focus();
    if (document.activeElement !== canvas) return;
    const candidates = ctx.uiRoot.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, [tabindex]');
    for (const candidate of candidates) {
      if (candidate.tabIndex < 0) continue;
      candidate.focus();
      if (document.activeElement === candidate) return;
    }
    if (!ctx.uiRoot.hasAttribute('tabindex')) ctx.uiRoot.tabIndex = -1;
    ctx.uiRoot.focus();
  }

  window.addEventListener('keydown', event => {
    if (panelOpen || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target !== canvas && event.target !== document.body && event.target !== document.documentElement) return;
    if (!rig.configured) return;
    switch (event.key.toLowerCase()) {
      case 'tab':
        if (document.activeElement !== canvas) return;
        pointerActive = false;
        if (!picking.cycle(event.shiftKey)) return;
        break;
      case 'escape':
        if (document.activeElement !== canvas) return;
        focusUI();
        break;
      case 'enter': if (!picking.select()) return; break;
      case 'arrowleft': case 'a': rig.orbit(-5, 0); break;
      case 'arrowright': case 'd': rig.orbit(5, 0); break;
      case 'arrowup': rig.orbit(0, 5); break;
      case 'arrowdown': rig.orbit(0, -5); break;
      case '+': case '=': rig.zoom(1 / 1.1); break;
      case '-': rig.zoom(1.1); break;
      default: return;
    }
    event.preventDefault();
  }, options);

  return {
    frame() {
      picking.frame(pointerActive ? ndc : null);
    },
    dispose() {
      listeners.abort();
      offSettings();
      offPanel();
      picking.setClickable([]);
      status.remove();
      if (originalTabIndex === null) canvas.removeAttribute('tabindex');
      else canvas.setAttribute('tabindex', originalTabIndex);
    },
  };
}

let controls: ReturnType<typeof listen> | undefined;
export default {
  id: 'input', order: 10,
  async init(ctx) {
    if (typeof document === 'undefined') ctx.services.provide('picking', new Picking(ctx));
    else {
      await prepareContent(ctx.settings.load().language);
      controls = listen(ctx);
    }
  },
  frame() { controls?.frame(); },
  dispose() { controls?.dispose(); controls = undefined; },
} satisfies GameSystem;
