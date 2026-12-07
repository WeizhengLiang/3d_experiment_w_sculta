import type { GameEvents } from '../core/events';
import type { GameContext } from '../core/system';
import type { Case } from './schema';

// Fractions of the authored storm duration and peak strength.
const stormPhases = [
  { at: 0, phase: 'calm', strength: 0 },
  { at: 0.2, phase: 'build', strength: 0.5 },
  { at: 0.5, phase: 'peak', strength: 1 },
  { at: 0.8, phase: 'settle', strength: 0.25 },
] as const;

export class CaseFlow {
  private ticks = 0;
  private nextPhase = 0;
  private durationReached = false;
  private playback?: symbol;
  private disposed = false;

  constructor(private readonly ctx: GameContext, readonly data: Case) {}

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
    await services.get('collapse').prepare(this.data.dioramaId);
    if (!this.disposed) state.goto('storm');
  }

  stateChanged({ from, to }: GameEvents['state:change']) {
    if (to === 'storm' && from !== 'pause') this.advancePhases(0);
    if (to === 'storm' && from === 'pause') this.finishStorm();
    if (from === 'storm' && to === 'investigate') {
      if (!this.durationReached || this.playback) {
        this.skipCollapse();
        this.setPhase('after', 0);
      }
      this.ctx.services.get('look').setLight('dusk');
    }
    if (to === 'caseResult') void this.playCollapse();
  }

  fixedUpdate(stepS: number) {
    if (this.ctx.state.state !== 'storm') return;
    const elapsedS = ++this.ticks * stepS;
    this.advancePhases(elapsedS / this.data.storm.durationS);
    this.durationReached = elapsedS >= this.data.storm.durationS;
    this.finishStorm();
  }

  private advancePhases(fraction: number) {
    while (this.nextPhase < stormPhases.length && stormPhases[this.nextPhase].at <= fraction) {
      const { phase, strength } = stormPhases[this.nextPhase++];
      this.setPhase(phase, strength * this.data.storm.strength);
      if (phase === 'build') this.ctx.services.get('look').setLight('storm');
      if (phase === 'peak') void this.playCollapse();
    }
  }

  private setPhase(phase: GameEvents['storm:phase']['phase'], intensity: number) {
    this.ctx.events.emit({ type: 'storm:phase', payload: { caseId: this.data.id, phase, intensity } });
    this.ctx.services.get('audio').setStormIntensity(intensity);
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
        this.playback = undefined;
        this.finishStorm();
      }
    }
  }

  private finishStorm() {
    if (!this.disposed && this.durationReached && !this.playback && this.ctx.state.state === 'storm') {
      this.setPhase('after', 0);
      this.ctx.state.goto('investigate');
    }
  }

  private skipCollapse() {
    this.playback = undefined;
    this.ctx.services.get('collapse').skip();
  }

  dispose() {
    this.disposed = true;
    if (this.playback) this.skipCollapse();
  }
}
