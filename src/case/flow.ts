import type { GameEvents } from '../core/events';
import type { GameContext } from '../core/system';
import type { Case } from './schema';

export class CaseFlow {
  private ticks = 0;
  private storm: 'waiting' | 'active' | 'ended' = 'waiting';
  private playback: 'ready' | symbol | 'finished' = 'ready';
  private disposed = false;
  private readonly unsubscribe: (() => void)[];

  constructor(private readonly ctx: GameContext, readonly data: Case) {
    // Subscribe per case, after the effects system has installed its storm exit lighting.
    this.unsubscribe = [
      ctx.events.on('storm:phase', phase => this.stormPhase(phase)),
      ctx.events.on('state:change', change => this.stateChanged(change)),
    ];
  }

  async start() {
    const { events, services, state } = this.ctx;
    if (state.state !== 'caseIntro' && !state.goto('caseIntro')) {
      throw new Error(`Cannot enter caseIntro from ${state.state}.`);
    }
    events.emit({ type: 'case:start', payload: { caseId: this.data.id } });
    const scene = await services.get('diorama').load(this.data.dioramaId);
    if (this.disposed) return;
    const look = services.get('look');
    look.setLight('calm');
    look.setFocus(scene.camera.target);
    await services.get('collapse').prepare(this.data.storm.trackUrl);
    if (!this.disposed) state.goto('storm');
  }

  private stateChanged({ from, to }: GameEvents['state:change']) {
    if (to === 'storm' && from === 'pause') this.finishStorm();
    if (from === 'storm' && to === 'investigate') {
      if (this.playback === 'ready') void this.playCollapse();
      if (typeof this.playback === 'symbol') this.skipCollapse();
      if (this.storm !== 'ended') this.ctx.services.get('audio').setStormIntensity(0);
      this.ctx.services.get('look').setLight('dusk');
    }
    if (to === 'caseResult') void this.playCollapse();
  }

  fixedUpdate(stepS: number) {
    // A no-op effects system never emits phases. Keep that case playable on the game clock.
    if (this.ctx.state.state !== 'storm' || this.storm !== 'waiting') return;
    if (++this.ticks * stepS >= this.data.storm.durationS) {
      this.storm = 'ended';
      this.finishStorm();
    }
  }

  private stormPhase({ caseId, phase, intensity }: GameEvents['storm:phase']) {
    if (caseId !== this.data.id || this.ctx.state.state !== 'storm') return;
    this.storm = phase === 'after' ? 'ended' : 'active';
    this.ctx.services.get('audio').setStormIntensity(intensity);
    if (phase === 'peak' && this.playback === 'ready') void this.playCollapse();
    if (phase === 'after') this.finishStorm();
  }

  private async playCollapse() {
    const playback = Symbol();
    this.playback = playback;
    const collapse = this.ctx.services.get('collapse');
    try {
      await collapse.play();
    } catch (error) {
      console.error(`Collapse playback failed for case "${this.data.id}".`, error);
      if (this.playback === playback) collapse.skip();
    } finally {
      if (this.playback === playback) {
        this.playback = 'finished';
        this.finishStorm();
      }
    }
  }

  private finishStorm() {
    if (this.disposed || this.storm !== 'ended' || this.ctx.state.state !== 'storm') return;
    if (this.playback === 'ready') void this.playCollapse();
    else if (this.playback === 'finished') this.ctx.state.goto('investigate');
  }

  private skipCollapse() {
    this.playback = 'finished';
    this.ctx.services.get('collapse').skip();
  }

  dispose() {
    this.disposed = true;
    for (const off of this.unsubscribe) off();
    if (typeof this.playback === 'symbol') this.skipCollapse();
  }
}
