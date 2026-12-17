import { h, render } from 'preact';
import type { GameSystem } from '../core/system';
import { installLoading } from './loading';
import './overlay.css';

let root: HTMLElement | undefined;
export let loadingScreen: ReturnType<typeof installLoading> | undefined;

export function beginLoading(ctx: Parameters<typeof installLoading>[0]) {
  return loadingScreen ??= installLoading(ctx);
}

export default {
  id: 'ui', order: 100,
  async init(ctx) {
    if (typeof document === 'undefined') return;
    root = ctx.uiRoot;
    // Input uses document order to distinguish entering the scene forwards from Shift+Tab.
    const canvas = ctx.renderer.domElement;
    if (root.parentElement === canvas.parentElement) canvas.before(root);
    const loading = beginLoading(ctx);
    const { Overlay } = await import('./overlay');
    render(h(Overlay, { ctx, loading }), root);
  },
  dispose() {
    if (root) render(null, root);
    loadingScreen?.dispose();
    loadingScreen = undefined;
    root = undefined;
  },
} satisfies GameSystem;
