import { MeshStandardMaterial } from 'three/webgpu';
import type { GameSystem } from '../core/system';

export default {
  id: 'look', order: 90,
  init({ services }) {
    const placeholder = new MeshStandardMaterial();
    services.provide('look', { setLight() {}, setFocus() {}, material: () => placeholder });
  },
} satisfies GameSystem;
