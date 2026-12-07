import type { GameSystem } from '../core/system';

export default {
  id: 'world', order: 40,
  init({ services }) {
    services.provide('wind', {
      direction: [0, 0, 0], intensity: 0,
      sample(_p, out = [0, 0, 0]) {
        out.fill(0);
        return out;
      },
    });
  },
} satisfies GameSystem;
