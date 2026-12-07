import type { GameSystem } from '../core/system';

export default {
  id: 'input', order: 10,
  init({ services }) {
    services.provide('picking', { setClickable() {}, focus() {} });
  },
} satisfies GameSystem;
