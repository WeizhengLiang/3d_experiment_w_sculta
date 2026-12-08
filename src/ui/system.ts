import { h, render } from 'preact';
import type { GameSystem } from '../core/system';
import { Overlay } from './overlay';
import { installLoading } from './loading';
import './overlay.css';

let root: HTMLElement | undefined;
export let loadingScreen: ReturnType<typeof installLoading> | undefined;

export default {
  id: 'ui', order: 100,
  init(ctx) {
    if (typeof document === 'undefined') return;
    root = ctx.uiRoot;
    // Input uses document order to distinguish entering the scene forwards from Shift+Tab.
    const canvas = ctx.renderer.domElement;
    if (root.parentElement === canvas.parentElement) canvas.before(root);
    loadingScreen = installLoading(ctx);
    render(h(Overlay, { ctx, loading: loadingScreen }), root);
  },
  dispose() {
    if (root) render(null, root);
    loadingScreen?.dispose();
    loadingScreen = undefined;
    root = undefined;
  },
} satisfies GameSystem;
