import { PointLight } from 'three/webgpu';
import type { GameContext, GameSystem } from '../core/system';
import { StormWind } from '../world/wind';
import { DustBursts } from './bursts';
import { caseWeather } from './cases';
import { Lightning } from './lightning';
import { createParticles } from './particles';
import { Storm, type StormCase } from './storm';

function mount(ctx: GameContext) {
  const wind = ctx.services.get('wind');
  if (!(wind instanceof StormWind)) throw new Error('Storm requires the world wind field');
  const storm = new Storm(wind, payload => {
    if (payload.phase === 'build') ctx.services.get('look').setLight('storm', 1.5);
    if (payload.phase === 'after') ctx.services.get('look').setLight('calm', 1.5);
    ctx.events.emit({ type: 'storm:phase', payload });
  });
  const bursts = new DustBursts(ctx.scene, wind);
  const lightning = new Lightning();
  const light = new PointLight(0xd9deff, 0, 40);
  light.name = 'Sheet lightning';
  light.position.set(-4, 6, -3);
  let particles: ReturnType<typeof createParticles> | undefined;
  let selectedId = '';
  let flashLimit = ctx.settings.load().flashLimit;

  function end() {
    storm.stop();
    particles?.dispose();
    particles = undefined;
    light.removeFromParent();
    light.intensity = 0;
  }

  function begin(weather: StormCase | undefined) {
    if (!weather) return;
    storm.start(weather);
    ctx.scene.add(light);
  }

  const subscriptions = [
    ctx.events.on('case:start', ({ caseId }) => {
      selectedId = caseId;
      const weather = caseWeather(caseId);
      if (ctx.state.state === 'storm' && storm.caseId !== caseId) {
        end();
        begin(weather);
      } else if (weather && ctx.state.state !== 'storm') {
        wind.reset(weather.storm.windDir, weather.id);
      }
    }),
    ctx.events.on('settings:change', ({ settings }) => { flashLimit = settings.flashLimit; }),
    ctx.events.on('state:change', ({ from, to }) => {
      if (to === 'pause' || from === 'pause') return;
      if (from === 'storm') end();
      if (to === 'caseIntro' || to === 'hub') bursts.clear();
      if (to === 'hub') selectedId = '';
      if (to === 'storm' && storm.phase === 'after') {
        begin(caseWeather(selectedId || ctx.services.get('caseRuntime').view().caseId));
      }
    }),
    ctx.events.on('break', ({ at, kind }) => {
      bursts.spawn(at, (kind === 'snap' ? 1 : 0.65) + Math.min(wind.intensity, 1) * 0.35);
    }),
    ctx.events.on('impact', ({ at, speed }) => {
      bursts.spawn(at, Math.min(2.8, 0.35 + 0.22 * Math.max(0, speed)));
    }),
  ];

  return {
    step(stepS: number) {
      if (ctx.state.state === 'pause') return;
      if (ctx.state.state === 'storm') storm.step(stepS);
      bursts.step(stepS);
    },
    frame() {
      if (storm.phase === 'after') {
        if (light.parent) end();
        return;
      }
      if (!particles) {
        particles = createParticles(ctx.tier, wind);
        ctx.scene.add(particles.grains);
      }
      particles.update(ctx.renderer);
      const charged = storm.phase === 'peak' && wind.intensity > 0;
      light.intensity = 48 * lightning.brightness(storm.time, charged, flashLimit, performance.now());
    },
    dispose() {
      subscriptions.forEach(remove => remove());
      end();
      bursts.dispose();
      light.dispose();
    },
  };
}

class StormEffects implements GameSystem {
  readonly id = 'vfx';
  readonly order = 50;
  private effects?: ReturnType<typeof mount>;

  init(ctx: GameContext) { this.effects = mount(ctx); }
  fixedUpdate(_ctx: GameContext, stepS: number) { this.effects?.step(stepS); }
  frame() { this.effects?.frame(); }
  dispose() { this.effects?.dispose(); this.effects = undefined; }
}

export default new StormEffects();
