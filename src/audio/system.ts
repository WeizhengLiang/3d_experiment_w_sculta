import type { GameSystem } from '../core/system';

export default {
  id: 'audio', order: 95,
  init({ services }) {
    services.provide('audio', { async unlock() {}, setStormIntensity() {}, ui() {}, voice() {} });
  },
} satisfies GameSystem;
