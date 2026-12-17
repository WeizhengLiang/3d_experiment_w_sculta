import type { GameEvents } from '../core/events';
import type { CollapseService, GameContext, GameSystem } from '../core/system';
import { TrackPlayer } from './player';
import { collapseTrackSchema, type CollapseTrack } from './track';
import { BoxWorld, loadRapier } from './world';

class Collapse implements CollapseService {
  private player?: TrackPlayer;
  private request?: AbortController;
  private tick = 0;
  private impactTicks: number[] = [];

  constructor(private readonly ctx: GameContext) {}

  async prepare(dioramaIdOrTrackUrl: string, adjust?: (track: CollapseTrack) => void) {
    if (this.ctx.state.state === 'boot' || this.ctx.state.state === 'title') {
      throw new Error('Prepare a collapse after leaving title');
    }
    this.clear();
    const request = new AbortController();
    this.request = request;
    // Case flow can pass Case.storm.trackUrl directly. A bare diorama id uses its asset directory.
    const url = /[/?#]|\.json$/i.test(dioramaIdOrTrackUrl)
      ? dioramaIdOrTrackUrl
      : import.meta.env.BASE_URL + 'assets/tracks/' + encodeURIComponent(dioramaIdOrTrackUrl) + '/track.json';
    const [api, track] = await Promise.all([
      loadRapier(),
      fetch(url, { signal: request.signal }).then(async response => {
        if (!response.ok) throw new Error('Loading ' + url + ' failed: ' + response.status);
        return collapseTrackSchema.parse(await response.json());
      }),
    ]);
    request.signal.throwIfAborted();
    adjust?.(track);
    this.player = new TrackPlayer(this.ctx, track, () => new BoxWorld(api), hit => this.impact(hit));
  }

  async play() {
    if (!this.player) throw new Error('Prepare a collapse before playing it');
    await this.player.play();
  }

  skip() { this.player?.skip(); }

  private impact(hit: GameEvents['impact']) {
    while (this.impactTicks.length && this.tick - this.impactTicks[0] >= 60) this.impactTicks.shift();
    if (this.impactTicks.length < 30) {
      this.impactTicks.push(this.tick);
      this.ctx.events.emit({ type: 'impact', payload: hit });
    }
  }

  step() {
    if (this.ctx.state.state === 'pause') return;
    this.tick++;
    this.player?.step();
  }

  draw(alpha: number) {
    if (this.ctx.state.state !== 'pause') this.player?.draw(alpha);
  }

  clear() {
    this.request?.abort();
    this.player?.clear();
    this.player = undefined;
  }
}

let collapse: Collapse | undefined;
let unsubscribe: (() => void) | undefined;

export default {
  id: 'physics', order: 30,
  init(ctx) {
    const service = new Collapse(ctx);
    ctx.services.provide('collapse', service);
    collapse = service;
    unsubscribe = ctx.events.on('state:change', ({ to }) => {
      if (to === 'hub' || to === 'credits') service.clear();
    });
  },
  fixedUpdate() { collapse?.step(); },
  frame(_ctx, alpha) { collapse?.draw(alpha); },
  dispose() {
    unsubscribe?.();
    collapse?.clear();
    collapse = undefined;
  },
} satisfies GameSystem;
