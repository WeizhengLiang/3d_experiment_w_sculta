import {
  Color, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera,
  PlaneGeometry, Scene, WebGPURenderer,
} from 'three/webgpu';
import { GameClock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, SystemRunner, type GameContext, type MaterialKind } from '../../../src/core/system';
import input from '../../../src/input/system';
import sceneSystem from '../../../src/scene/system';

declare global {
  interface Window {
    sceneFixture: GameContext;
    sceneProbe: { draw(alpha: number): void; materialCounts(): { live: number; created: number } };
  }
}

const canvas = document.querySelector('canvas')!;
const renderer = new WebGPURenderer({ canvas, antialias: true, forceWebGL: true });
await renderer.init();
renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
renderer.shadowMap.enabled = true;
const camera = new PerspectiveCamera(30, canvas.clientWidth / canvas.clientHeight, 0.1, 100);
const scene = new Scene();
scene.background = new Color(0xe7d9c5);
const floor = new Mesh(new PlaneGeometry(60, 60), new MeshStandardMaterial({ color: 0xd9c9b2 }));
floor.rotation.x = -Math.PI / 2;
floor.receiveShadow = true;
const sun = new DirectionalLight(0xffebd4, 2.4);
sun.position.set(-4, 7, 5);
sun.castShadow = true;
sun.shadow.normalBias = 0.02;
scene.add(floor, sun, new HemisphereLight(0xfff2de, 0xa59991, 1.3));

const events = new EventBus();
const clock = new GameClock(seconds => runner.fixedUpdate(seconds));
const ctx: GameContext = {
  renderer, scene, camera, events, clock, state: new StateMachine(events), tier: 'webgl2',
  services: new ServiceRegistry(), settings: settingsStore, save: saveStore, uiRoot: document.querySelector('aside')!,
};
const colors: Record<MaterialKind, number> = {
  wood: 0xa26f43, clay: 0xad523a, salt: 0xe1dfd0, metal: 0x70787c, cloth: 0x837085,
};
let createdMaterials = 0;
const liveMaterials = new Set<MeshStandardMaterial>();
ctx.services.provide('look', {
  material(kind) {
    const material = new MeshStandardMaterial({ color: colors[kind], roughness: 1 });
    createdMaterials++;
    liveMaterials.add(material);
    material.addEventListener('dispose', () => liveMaterials.delete(material));
    return material;
  },
  setFocus() {}, setLight() {},
});
const runner = new SystemRunner(ctx, [input, sceneSystem]);
await runner.init((_id, error) => { throw error; });
const visited: string[] = [];
events.on('pick:hover', ({ objectId }) => {
  canvas.dataset.hover = objectId ?? '';
  if (objectId) visited.push(objectId);
  document.getElementById('visited')!.textContent = visited.slice(-3).join(' → ');
});
events.on('pick:select', ({ objectId }) => { canvas.dataset.select = objectId; });
const manifest = await ctx.services.get('diorama').load('three-boxes');
window.sceneFixture = ctx;
function draw(alpha: number) {
  runner.frame(alpha);
  renderer.render(scene, camera);
  const yaw = Math.round(Math.atan2(camera.position.x, camera.position.z) * 180 / Math.PI);
  document.getElementById('view')!.textContent = `Yaw ${yaw}° · Height ${camera.position.y.toFixed(2)} m`;
  canvas.dataset.loaded = manifest.id;
}
window.sceneProbe = { draw, materialCounts: () => ({ live: liveMaterials.size, created: createdMaterials }) };
let previous = performance.now();
await renderer.setAnimationLoop(now => {
  draw(clock.advance(Math.max(0, now - previous) / 1000));
  previous = now;
});
