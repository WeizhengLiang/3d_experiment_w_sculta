import type { GameSystem } from '../core/system';

export default {
  id: 'scene', order: 60,
  init({ services }) {
    services.provide('diorama', {
      async load(id) {
        return {
          id, sizeM: [0, 0, 0], models: [], light: 'calm',
          camera: { target: [0, 0, 0], distance: 0, pitchDeg: 0, yawDeg: 0, orbitLimitDeg: 0, zoom: [1, 1] },
        };
      },
      object: () => undefined,
      current: () => null,
    });
  },
} satisfies GameSystem;
