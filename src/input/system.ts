import { Vector2 } from 'three/webgpu';
import type { GameContext, GameSystem } from '../core/system';
import { rigFor } from '../scene/camera-rig';
import { Picking } from './picking';

function listen(ctx: GameContext, picking: Picking) {
  const canvas = ctx.renderer.domElement;
  const rig = rigFor(ctx.camera);
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  const ndc = new Vector2();
  let panelOpen = false;
  let pointerActive = false;
  let press: { id: number; x: number; y: number } | undefined;
  let dragged = false;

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
  window.addEventListener('keydown', event => {
    if (panelOpen || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target !== canvas && event.target !== document.body && event.target !== document.documentElement) return;
    if (!rig.configured) return;
    switch (event.key.toLowerCase()) {
      case 'tab':
        pointerActive = false;
        if (!picking.cycle(event.shiftKey, canvas.clientHeight)) return;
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
    frame() { if (pointerActive) picking.pointAt(ndc); },
    dispose() { listeners.abort(); offPanel(); picking.setClickable([]); },
  };
}

let controls: ReturnType<typeof listen> | undefined;
export default {
  id: 'input', order: 10,
  init(ctx) {
    const picking = new Picking(ctx);
    ctx.services.provide('picking', picking);
    if (typeof document !== 'undefined') controls = listen(ctx, picking);
  },
  frame() { controls?.frame(); },
  dispose() { controls?.dispose(); controls = undefined; },
} satisfies GameSystem;
