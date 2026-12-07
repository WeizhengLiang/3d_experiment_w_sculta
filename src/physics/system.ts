import type { GameSystem } from '../core/system';

export default {
  id: 'physics', order: 30,
  init({ services }) {
    services.provide('collapse', { async prepare() {}, async play() {}, skip() {} });
  },
} satisfies GameSystem;
