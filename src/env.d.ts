/// <reference types="vite/client" />

declare const __BUILD_ID__: string;

interface Window {
  __salt?: import('./core/debug').TestHook;
}
