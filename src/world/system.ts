import type { GameSystem } from '../core/system';
import { StormWind } from './wind';

export default {
  id: 'world', order: 40,
  init({ services }) { services.provide('wind', new StormWind()); },
} satisfies GameSystem;
