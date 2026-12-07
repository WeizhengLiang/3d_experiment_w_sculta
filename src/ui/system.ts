import { h, render } from 'preact';
import type { GameSystem } from '../core/system';
import { Overlay } from './overlay';
import './overlay.css';

let root: HTMLElement | undefined;

export default {
  id: 'ui', order: 100,
  init(ctx) {
    if (typeof document === 'undefined') return;
    root = ctx.uiRoot;
    render(h(Overlay, { ctx }), root);
  },
  dispose() {
    if (root) render(null, root);
    root = undefined;
  },
} satisfies GameSystem;
