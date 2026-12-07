import { PerspectiveCamera, Scene } from 'three/webgpu';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Clock } from '../../../src/core/clock';
import { EventBus } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { defaultSettings, settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type Diorama, type GameContext } from '../../../src/core/system';
import audio from '../../../src/audio/system';

const { context, mix, score } = vi.hoisted(() => ({
  context: { state: 'suspended', currentTime: 0, resume: vi.fn(), close: vi.fn() },
  mix: { ui: vi.fn(), voice: vi.fn(), setStormIntensity: vi.fn(), setPan: vi.fn(), setVolumes: vi.fn(),
    stopSpeech: vi.fn(), strike: vi.fn(), dispose: vi.fn() },
  score: { schedule: vi.fn(), dispose: vi.fn() },
}));
vi.mock('zzfx', () => ({ ZZFX: { audioContext: context } }));
vi.mock('../../../src/audio/score', () => ({ Score: class { constructor() { return score; } } }));
vi.mock('../../../src/audio/mixer', () => ({ Mixer: class { constructor() { return mix; } } }));

async function game() {
  const events = new EventBus();
  const ctx: GameContext = {
    get renderer(): never { throw Error('Unused renderer'); },
    get uiRoot(): never { throw Error('Unused DOM'); },
    camera: new PerspectiveCamera(), scene: new Scene(), clock: new Clock(),
    events, state: new StateMachine(events), settings: settingsStore, save: saveStore,
    tier: 'webgl2', services: new ServiceRegistry(),
  };
  const model: Diorama['models'][number] = {
    id: 'latch', url: '', at: [0, 0, 0], rotDeg: [0, 0, 0], material: 'metal',
  };
  ctx.services.provide('diorama', {
    async load(): Promise<never> { throw Error('Unused load'); },
    object: () => undefined,
    current: () => ({
      id: 'pump', sizeM: [1, 1], models: [model], light: 'calm',
      camera: { target: [0, 0, 0], distance: 1, pitchDeg: 0, yawDeg: 0, orbitLimitDeg: 0, zoom: [1, 1] },
    }),
  });
  ctx.services.provide('wind', { direction: [1, 0, 0], intensity: 0, sample: () => [1, 0, 0] });
  await audio.init(ctx);
  ctx.state.goto('title');
  return ctx;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('AudioContext', class {});
  vi.stubGlobal('window', new EventTarget());
  context.state = 'suspended';
  context.resume.mockImplementation(async () => { context.state = 'running'; });
});
afterEach(() => { audio.dispose(); vi.unstubAllGlobals(); });

it('rejects a suspended resume and retries on the next real input', async () => {
  const ctx = await game();
  context.resume.mockImplementationOnce(async () => {});
  await expect(ctx.services.get('audio').unlock()).rejects.toThrow(/suspended/);
  window.dispatchEvent(new Event('keydown'));
  await vi.waitFor(() => expect(context.state).toBe('running'));
  window.dispatchEvent(new Event('pointerdown'));
  expect(context.resume).toHaveBeenCalledTimes(2);
});

it('carries pre-unlock storm state through the gesture, camera orbit, settings and score transitions', async () => {
  const ctx = await game();
  const storm = (phase: 'build' | 'after', intensity: number) =>
    ctx.events.emit({ type: 'storm:phase', payload: { caseId: 'pump', phase, intensity } });
  storm('build', 0.72);
  await ctx.services.get('audio').unlock();
  expect(mix.setStormIntensity).toHaveBeenLastCalledWith(0.72);
  expect(mix.setPan).toHaveBeenLastCalledWith(1);
  ctx.camera.rotation.y = Math.PI;
  audio.frame();
  expect(mix.setPan).toHaveBeenLastCalledWith(-1);
  expect(score.schedule).not.toHaveBeenCalled();
  ctx.state.goto('hub');
  storm('build', 1);
  await vi.waitFor(() => { audio.frame(); expect(score.schedule).toHaveBeenLastCalledWith('storm', 0.12); });
  storm('after', 0.1);
  audio.frame();
  expect(score.schedule).toHaveBeenLastCalledWith('after', 0.12);
  const settings = defaultSettings();
  settings.volumes.effects = 0.3;
  ctx.events.emit({ type: 'settings:change', payload: { settings } });
  expect(mix.setVolumes).toHaveBeenLastCalledWith(settings.volumes);
});

it('routes physics and interaction events and stops listening on disposal', async () => {
  const ctx = await game();
  await ctx.services.get('audio').unlock();
  ctx.events.emit({ type: 'impact', payload: { objectId: 'beam', material: 'wood', speed: 3, at: [0, 0, 0] } });
  ctx.events.emit({ type: 'break', payload: { objectId: 'latch', kind: 'snap', at: [0, 0, 0] } });
  expect(mix.strike.mock.calls).toEqual([['wood', 3, 'impact'], ['metal', 8, 'snap']]);
  ctx.events.emit({ type: 'pick:hover', payload: { objectId: null } });
  ctx.events.emit({ type: 'pick:select', payload: { objectId: 'latch' } });
  ctx.events.emit({ type: 'ui:panel', payload: { panel: null } });
  expect(mix.ui.mock.calls).toEqual([['select'], ['back']]);
  ctx.services.get('audio').voice('keeper', 'The latch.');
  expect(mix.voice).toHaveBeenCalledWith(expect.objectContaining({ pitch: expect.any(Number) }), 'The latch.');
  audio.dispose();
  ctx.events.emit({ type: 'pick:select', payload: { objectId: 'beam' } });
  expect(mix.ui).toHaveBeenCalledTimes(2);
});
