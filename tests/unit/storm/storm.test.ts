import { InstancedMesh, Matrix4, PerspectiveCamera, Scene } from 'three/webgpu';
import { expect, it } from 'vitest';
import { GameClock } from '../../../src/core/clock';
import { EventBus, type GameEvents, type Vec3 } from '../../../src/core/events';
import { saveStore } from '../../../src/core/save';
import { settingsStore } from '../../../src/core/settings';
import { StateMachine } from '../../../src/core/state';
import { ServiceRegistry, type GameContext } from '../../../src/core/system';
import vfx from '../../../src/vfx/system';
import world from '../../../src/world/system';
import { StormWind } from '../../../src/world/wind';
import { Storm } from '../../../src/vfx/storm';
import { Lightning } from '../../../src/vfx/lightning';

it('replays seeded gusts and samples in place along the case wind direction', () => {
  function run(seed: string) {
    const wind = new StormWind();
    wind.reset([0, 3, -4], seed);
    const out: Vec3 = [1, 2, 3];
    return [0, 1, 2].map(time => {
      wind.advance(time, 0.7, 1 / 60);
      expect(wind.sample([2, 0, 4], out)).toBe(out);
      expect(out[0]).toBe(0);
      expect(out[1]).toBeGreaterThan(0);
      expect(out[2] / out[1]).toBeCloseTo(-4 / 3);
      expect(wind.sample([4, 0, 4])).not.toEqual(out);
      return [...out];
    });
  }
  const first = run('pump-house');
  expect(first).toEqual(run('pump-house'));
  expect(first[0]).not.toEqual(first[1]);
  expect(first).not.toEqual(run('salt-pan'));
});

it.each([4, 30])('runs every phase over the configured %i seconds', durationS => {
  const phases: GameEvents['storm:phase'][] = [];
  const wind = new StormWind();
  const storm = new Storm(wind, phase => phases.push(phase));
  storm.start({ id: 'rake', storm: { durationS, windDir: [0, 0, -1], strength: 2 } });
  const clock = new GameClock(dt => storm.step(dt));
  let frame = 0;
  for (const [fraction, name] of [[0, 'calm'], [0.15, 'build'], [0.45, 'peak'], [0.7, 'settle'], [1, 'after']] as const) {
    const boundary = Math.ceil(durationS * 60 * fraction);
    if (boundary > 0) {
      clock.step(boundary - frame - 1);
      expect(phases.at(-1)?.phase).not.toBe(name);
      clock.step(1);
    }
    frame = boundary;
    expect(phases.at(-1)).toEqual({ caseId: 'rake', phase: name, intensity: wind.intensity });
    if (name === 'peak') expect(wind.intensity).toBe(2);
  }
  clock.step(60);
  expect(phases.map(p => p.phase)).toEqual(['calm', 'build', 'peak', 'settle', 'after']);
  expect(wind.sample([1, 2, 3]).every(v => v === 0)).toBe(true);
});

function mountSystems() {
  const events = new EventBus();
  const clock = new GameClock(dt => vfx.fixedUpdate(ctx, dt));
  const state = new StateMachine(events);
  const ctx: GameContext = {
    events, clock, state, settings: settingsStore, save: saveStore, services: new ServiceRegistry(),
    tier: 'webgl2', scene: new Scene(), camera: new PerspectiveCamera(),
    get renderer(): never { throw new Error('Unexpected draw'); },
    get uiRoot(): never { throw new Error('Unexpected UI'); },
  };
  world.init(ctx);
  vfx.init(ctx);
  ctx.services.provide('look', {
    setLight() {}, setFocus() {}, material() { throw new Error('Unexpected material request'); },
  });
  return ctx;
}

it('exposes the same wind through the game systems and preserves the phase across pause', () => {
  const { events, clock, state, services } = mountSystems();
  const phases: GameEvents['storm:phase'][] = [];
  events.on('storm:phase', event => phases.push(event));
  try {
    const wind = services.get('wind');
    state.goto('title');
    state.goto('hub');
    events.emit({ type: 'case:start', payload: { caseId: 'pump-house' } });
    state.goto('caseIntro');
    state.goto('storm');
    clock.step(269);
    state.goto('pause');
    clock.step(1800);
    expect(phases.map(p => p.phase)).toEqual(['calm']);
    state.goto('storm');
    clock.step(1);
    expect(phases.map(p => p.phase)).toEqual(['calm', 'build']);
    expect(wind.sample([0, 0, 0])[0]).toBeGreaterThan(0);
    state.goto('investigate');
    expect(wind.intensity).toBe(0);
    expect(phases.at(-1)?.phase).toBe('after');
  } finally {
    vfx.dispose();
  }
});

it('limits visible lightning on a fast clock and replaces strikes with a continuous glow', () => {
  const lightning = new Lightning();
  const starts: number[] = [];
  let previous = 0;
  for (let frame = 0; frame < 1200; frame++) {
    const wallMs = frame * 1000 / 60;
    const value = lightning.brightness(frame * 0.31, true, false, wallMs);
    if (value > 0 && previous === 0) starts.push(wallMs);
    previous = value;
  }
  expect(starts.length).toBeGreaterThan(3);
  for (const start of starts) expect(starts.filter(t => t >= start && t < start + 1000).length).toBeLessThanOrEqual(3);
  const glow = Array.from({ length: 600 }, (_, i) => lightning.brightness(i / 60, true, true, i * 1000 / 60));
  expect(Math.min(...glow)).toBeGreaterThan(0);
  expect(Math.max(...glow.map((v, i) => Math.abs(v - (glow[i - 1] ?? v))))).toBeLessThan(0.01);
});

it('counts a new strike even if fast-forward never presents a dark frame between strikes', () => {
  const lightning = new Lightning();
  // Alternate the onset and tail of successive game-time strikes inside one wall second.
  const peaks = Array.from({ length: 30 }, (_, i) =>
    lightning.brightness(i * 3.1 + (i % 2 ? 0.13 : 0.001), true, false, i * 16),
  );
  expect(peaks.filter(value => value > 1)).toHaveLength(1);
});

it('advects a particle by the wind that physics samples at the start of each fixed step', () => {
  const wind = new StormWind();
  const storm = new Storm(wind, () => {});
  storm.start({ id: 'pan', storm: { durationS: 4, windDir: [3, 1, -4], strength: 1 } });
  const p: Vec3 = [2, 1, 3];
  const origin: Vec3 = [...p];
  const lane = wind.laneGain(p[0], p[2]);
  for (let i = 0; i < 240; i++) {
    const velocity = wind.sample(p);
    storm.step(1 / 60);
    for (let axis = 0; axis < 3; axis++) {
      p[axis] += velocity[axis] / 60;
      expect(origin[axis] + wind.direction[axis] * wind.travel * lane).toBeCloseTo(p[axis], 10);
    }
  }
});

it('emits local dust at a fracture or collision and clears it after its lifetime', () => {
  const { scene, events, clock } = mountSystems();
  try {
    const at: Vec3 = [2, 1, -3];
    events.emit({ type: 'break', payload: { objectId: 'beam', at, kind: 'snap' } });
    for (const speed of [0, 1, 8]) {
      events.emit({ type: 'impact', payload: { objectId: 'shard', at, material: 'clay', speed } });
    }
    const clouds = scene.children.filter(object => object instanceof InstancedMesh);
    expect(clouds).toHaveLength(4);
    for (const cloud of clouds) expect(cloud.position.toArray()).toEqual(at);
    const scale = (cloud: InstancedMesh) => {
      const matrix = new Matrix4();
      cloud.getMatrixAt(0, matrix);
      return matrix.getMaxScaleOnAxis();
    };
    expect(scale(clouds[3])).toBeGreaterThan(scale(clouds[2]));
    clock.step(60);
    expect(scene.children).toHaveLength(0);
  } finally {
    vfx.dispose();
  }
});

it('keeps the wind idle when the requested case has no weather data', () => {
  const { events, state, services } = mountSystems();
  try {
    state.goto('title');
    state.goto('hub');
    events.emit({ type: 'case:start', payload: { caseId: 'missing-case' } });
    state.goto('caseIntro');
    state.goto('storm');
    expect(services.get('wind').intensity).toBe(0);
  } finally {
    vfx.dispose();
  }
});
