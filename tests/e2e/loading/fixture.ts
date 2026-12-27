import { BoxGeometry, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGPURenderer } from 'three/webgpu';
import { EventBus } from '../../../src/core/events';
import { hubCases } from '../../../src/case/hub';
import { saveStore } from '../../../src/core/save';
import { StateMachine } from '../../../src/core/state';
import { installLoading } from '../../../src/ui/loading';

const events = new EventBus();
const state = new StateMachine(events);
const uiRoot = document.querySelector('main')!;
const renderer = new WebGPURenderer({ forceWebGL: true });
await renderer.init();
uiRoot.append(renderer.domElement);
const scene = new Scene();
scene.add(new Mesh(new BoxGeometry(), new MeshBasicMaterial()));
const camera = new PerspectiveCamera();
camera.position.z = 3;

const loading = installLoading({ events, uiRoot });
state.goto('title');
document.querySelector('#hub')!.addEventListener('click', () => {
  state.goto('hub');
  loading.warm(hubCases(saveStore.load().save).find(marker => marker.state === 'open')?.caseId);
});
document.querySelector('#intro')!.addEventListener('click', () => {
  state.goto('caseIntro');
  events.emit({ type: 'case:start', payload: { caseId: 'pump-house' } });
});
document.querySelector('#ready')!.addEventListener('click', () => loading.caseReady());
document.querySelector('#storm')!.addEventListener('click', () => state.goto('storm'));
document.querySelector('#frame')!.addEventListener('click', () => {
  renderer.render(scene, camera);
  loading.frameDrawn();
});
