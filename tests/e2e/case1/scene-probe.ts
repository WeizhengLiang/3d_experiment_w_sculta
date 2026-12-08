import type { Page } from '@playwright/test';
import type { BufferGeometry, Camera, Color, Material, Mesh, Object3D, PerspectiveCamera, Scene } from 'three/webgpu';

declare global {
  interface Window {
    pumpView: { scene: Scene; camera: PerspectiveCamera };
  }
}

// Observe the scene and camera Chromium actually draws, including camera rig changes.
export async function observeView(page: Page) {
  await page.addInitScript(() => {
    function isPerspective(camera: Camera): camera is PerspectiveCamera {
      return 'isPerspectiveCamera' in camera && camera.isPerspectiveCamera === true;
    }
    const devtools = new EventTarget();
    Object.assign(window, { __THREE_DEVTOOLS__: devtools });
    devtools.addEventListener('observe', event => {
      const scene: Scene = (event as CustomEvent).detail;
      if (!scene.isScene) return;
      scene.onBeforeRender = (_renderer, _scene, camera) => {
        if (isPerspective(camera) && scene.getObjectByName('pump-house')) window.pumpView = { scene, camera };
      };
    });
  });
}

export function projectedPiece(page: Page, id: string) {
  return page.evaluate(id => {
    const { scene, camera } = window.pumpView;
    const piece = scene.getObjectByName(id);
    if (!piece) throw new Error('Missing drawn piece ' + id);
    const point = piece.getWorldPosition(piece.position.clone()).project(camera);
    const canvas = document.querySelector('canvas')!;
    return { x: (1 + point.x) * canvas.clientWidth / 2, y: (1 - point.y) * canvas.clientHeight / 2 };
  }, id);
}

export function materials(page: Page, ids: string[]) {
  return page.evaluate(ids => {
    type ColoredMaterial = Material & { color: Color };
    type ColoredMesh = Mesh<BufferGeometry, ColoredMaterial | ColoredMaterial[]>;
    const { scene } = window.pumpView;
    return Object.fromEntries(ids.map(id => {
      const root = scene.getObjectByName(id);
      const palette = new Map<string, number>();
      root?.traverseVisible((node: Object3D) => {
        if (!('isMesh' in node)) return;
        for (const material of [(node as ColoredMesh).material].flat()) {
          const { r, g, b } = material.color;
          palette.set(material.uuid, 0.2126 * r + 0.7152 * g + 0.0722 * b);
        }
      });
      return [id, [...palette].map(([uuid, luminance]) => ({ uuid, luminance }))];
    }));
  }, ids);
}
