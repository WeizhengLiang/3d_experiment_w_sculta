import type { GameEvents } from '../core/events';
import type { GameContext } from '../core/system';
import type { CollapseTrack } from '../physics/track';
import type { Case } from './schema';

// Move [start, end) from a silent, stationary part of the recording to its opening.
// The following beat (the caravan's sand deposit) stays on its original storm frame.
function moveHoldToOpening(track: CollapseTrack, start: number, end: number) {
  if (start < 1 || end <= start || end > track.frameCount) throw new Error('Opening hold is outside the track.');
  const duration = end - start;
  for (const group of track.breaks) {
    if (group.breakFrame >= end) continue;
    if (group.breakFrame >= start) throw new Error(`Opening hold contains the break of ${group.objectId}.`);
    const offset = start - group.breakFrame;
    for (const piece of group.pieces) {
      const previous = piece.frames[offset - 1];
      const removed = piece.frames.splice(offset, duration);
      if (removed.some(pose => pose.some((value, i) => value !== previous[i]))) {
        throw new Error(`${piece.id} moves during the opening hold.`);
      }
    }
    group.breakFrame += duration;
  }
  for (const hit of track.impacts) {
    if (hit.frame >= end) continue;
    if (hit.frame >= start) throw new Error(`Opening hold contains an impact on ${hit.objectId}.`);
    hit.frame += duration;
  }
}

// Contexts whose screen shows the intro and lets the player start the storm.
const introScreens = new WeakSet<GameContext>();

/**
 * Leave every loaded case at its intro until the caller moves the state to `storm`.
 * Without such a screen, as in a headless run, the storm follows the load.
 */
export function holdAtIntro(ctx: GameContext) {
  introScreens.add(ctx);
  return () => { introScreens.delete(ctx); };
}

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

  /** Resolves when the storm can begin. */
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
    await this.prepareCollapse();
    if (!this.disposed && !introScreens.has(this.ctx)) state.goto('storm');
  }

  private async prepareCollapse() {
    const { trackUrl } = this.data.storm;
    const collapse = this.ctx.services.get('collapse');
    const hold = /#openingHold=(\d+)-(\d+)$/.exec(trackUrl);
    if (!hold) return collapse.prepare(trackUrl);
    // The service fetches, parses and validates the track once, then moves the hold on that copy.
    return collapse.prepare(trackUrl.slice(0, hold.index), track => {
      moveHoldToOpening(track, Number(hold[1]), Number(hold[2]));
    });
  }

  private stateChanged({ from, to }: GameEvents['state:change']) {
    if (from === 'caseIntro' && to === 'storm') void this.playCollapse();
    if (to === 'storm' && from === 'pause') this.finishStorm();
    if (from === 'storm' && to === 'investigate') {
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
    if (this.playback === 'finished') this.ctx.state.goto('investigate');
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
