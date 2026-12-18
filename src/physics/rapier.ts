// Browsers resolve #rapier here (see package.json); Node, which cannot import a .wasm file, gets
// the build that carries the same WebAssembly as base64 text. Both start with init().
// Name only what the game uses, so the bundle can leave out the rest of Rapier.
declare module '@dimforge/rapier3d-deterministic/rapier_wasm3d.js' {
  /** Fetch and start the separate .wasm file. The rapier-wasm plugin in vite.config.ts adds this. */
  export function init(): Promise<void>;
}

export { init } from '@dimforge/rapier3d-deterministic/rapier_wasm3d.js';
export { ActiveEvents, ColliderDesc, EventQueue, HalfSpace, RigidBodyDesc, RigidBodyType, World } from '@dimforge/rapier3d-deterministic';
export type { RigidBody } from '@dimforge/rapier3d-deterministic';
