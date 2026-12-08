import type { GameEvents } from '../core/events';
import type { GameContext } from '../core/system';
import { Breakable } from './breakable';
import { LiveDebris } from './live-debris';
import type { CollapseTrack } from './track';
import type { BoxWorld } from './world';

export class TrackPlayer {
  private bindings: Breakable[] = [];
  private debris?: LiveDebris;
  private skipping = false;
  private readonly impacts = new Map<number, GameEvents['impact'][]>();
  private frame = 0;
  // Authored recordings include the calm and build phases before the first play call at peak.
  private pendingStormFrame?: number = 0;
  private playing?: { promise: Promise<void>; finish: () => void };

  constructor(
    private readonly ctx: GameContext, private readonly track: CollapseTrack,
    private readonly createWorld: () => BoxWorld,
    private readonly impact: (hit: GameEvents['impact']) => void,
  ) {
    for (const { frame, ...hit } of track.impacts) {
      const hits = this.impacts.get(frame) ?? [];
      hits.push(hit);
      this.impacts.set(frame, hits);
    }
  }

  play(): Promise<void> {
    if (this.playing) return this.playing.promise;
    this.clear();
    const diorama = this.ctx.services.get('diorama');
    const look = this.ctx.services.get('look');
    const breakableModels = diorama.current()?.models.filter(model => model.breakable)
      .map(model => diorama.object(model.id)) ?? [];
    this.bindings = this.track.breaks.map(group => {
      const intact = diorama.object(group.objectId);
      if (!intact) throw new Error('Missing intact collapse object: ' + group.objectId);
      const authored = breakableModels.some(root => root?.getObjectById(intact.id));
      const shards = authored ? group.pieces.map(piece => {
        const shard = diorama.object(piece.id);
        if (!shard) throw new Error(`Missing shard ${piece.id} for ${group.objectId}`);
        return shard;
      }) : undefined;
      return new Breakable(group, intact, look, shards);
    }).sort((a, b) => a.group.breakFrame - b.group.breakFrame);

    if (this.bindings.some(binding => binding.group.debris.length)) {
      this.debris = new LiveDebris(this.ctx.scene, this.bindings, this.createWorld());
    }
    let finish!: () => void;
    const promise = new Promise<void>(resolve => { finish = resolve; });
    this.playing = { promise, finish };
    const stormFrame = this.ctx.state.state === 'storm' && this.bindings.some(binding => binding.shards)
      ? this.pendingStormFrame ?? 0 : 0;
    this.pendingStormFrame = undefined;
    const start = Math.min(stormFrame, this.track.frameCount - 1);
    this.visitFrame(this.debris ? 0 : start);
    while (this.playing?.promise === promise && this.frame < start) this.step();
    return promise;
  }

  private visitFrame(frame: number) {
    const run = this.playing;
    this.frame = frame;
    for (const binding of this.bindings) {
      if (!binding.broken && binding.group.breakFrame <= frame) {
        const payload = binding.fracture(this.ctx.scene, frame);
        this.debris?.spawn(binding);
        this.ctx.events.emit({ type: 'break', payload });
        if (this.playing !== run || this.frame !== frame) return;
      }
      binding.draw(frame, 0);
    }
    if (!this.skipping) {
      for (const hit of this.impacts.get(frame) ?? []) {
        this.impact(hit);
        if (this.playing !== run || this.frame !== frame) return;
      }
    }
    if (frame === this.track.frameCount - 1) {
      this.playing?.finish();
      this.playing = undefined;
    }
  }

  step() {
    if (this.pendingStormFrame !== undefined && this.ctx.state.state === 'storm') this.pendingStormFrame++;
    const next = this.playing ? this.frame + 1 : this.frame;
    const debris = this.debris;
    const hits = debris?.step(next, this.ctx.services.get('wind')) ?? [];
    if (this.playing) this.visitFrame(next);
    for (const hit of hits) {
      if (this.skipping || this.debris !== debris || this.frame !== next) break;
      this.impact(hit);
    }
  }

  draw(alpha: number) {
    if (this.playing) for (const binding of this.bindings) binding.draw(this.frame, alpha);
  }

  skip() {
    const run = this.playing;
    if (!run || this.skipping) return;
    this.skipping = true;
    try {
      // With cosmetic contacts, advance the same fixed ticks without audiovisual impacts.
      // Revisit the current tick in case a break listener skipped between two fractures.
      this.visitFrame(this.debris ? this.frame : this.track.frameCount - 1);
      while (this.playing === run) this.step();
    } finally {
      this.skipping = false;
    }
  }

  clear() {
    this.playing?.finish();
    this.playing = undefined;
    this.debris?.dispose();
    this.debris = undefined;
    for (const binding of this.bindings) binding.clear();
    this.bindings = [];
  }
}
