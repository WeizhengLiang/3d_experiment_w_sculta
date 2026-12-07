import type { Mesh } from 'three/webgpu';
import type { GameEvents } from '../core/events';
import type { GameContext } from '../core/system';
import { Breakable, setPose } from './breakable';
import type { CollapseTrack } from './track';
import type { BoxWorld } from './world';

export class TrackPlayer {
  private bindings: Breakable[] = [];
  private readonly moving = new Map<string, Mesh>();
  private readonly chips: Mesh[] = [];
  private readonly impacts = new Map<number, GameEvents['impact'][]>();
  private frame = 0;
  private playing?: { promise: Promise<void>; finish: () => void };
  private world?: BoxWorld;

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
    this.bindings = this.track.breaks.map(group => {
      const intact = diorama.object(group.objectId);
      if (!intact) throw new Error('Missing intact collapse object: ' + group.objectId);
      return new Breakable(group, intact, look);
    }).sort((a, b) => a.group.breakFrame - b.group.breakFrame);

    let finish!: () => void;
    const promise = new Promise<void>(resolve => { finish = resolve; });
    this.playing = { promise, finish };
    this.visitFrame(0, false);
    return promise;
  }

  private spawnDebris(binding: Breakable) {
    for (const chip of binding.group.debris) {
      this.world ??= this.createWorld();
      if (!this.world.addDebris(chip, chip.pose, binding.group.material)) continue;
      const mesh = binding.addBox(chip, chip.pose);
      this.moving.set(chip.id, mesh);
      this.chips.push(mesh);
    }
  }

  private visitFrame(frame: number, skip: boolean) {
    const run = this.playing;
    this.frame = frame;
    for (const binding of this.bindings) {
      if (!binding.broken && binding.group.breakFrame <= frame) {
        const payload = binding.fracture(this.ctx.scene, frame);
        if (!skip) this.spawnDebris(binding);
        this.ctx.events.emit({ type: 'break', payload });
        if (this.playing !== run || this.frame !== frame) return;
      }
      binding.draw(frame, 0);
    }
    if (!skip) {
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
    if (this.world) {
      const world = this.world;
      world.step(this.ctx.services.get('wind'), hit => {
        if (this.world === world) this.impact(hit);
      });
      for (const [id, mesh] of this.moving) {
        const pose = this.world.pose(id);
        if (pose) setPose(mesh, pose);
        else this.moving.delete(id); // Evicted chips keep their last settled transform.
      }
    }
    if (this.playing) this.visitFrame(this.frame + 1, false);
  }

  draw(alpha: number) {
    if (this.playing) for (const binding of this.bindings) binding.draw(this.frame, alpha);
  }

  skip() {
    if (!this.playing) return;
    this.clearDebris();
    this.visitFrame(this.track.frameCount - 1, true);
  }

  private clearDebris() {
    this.world?.dispose();
    this.world = undefined;
    for (const mesh of this.chips) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
    }
    this.chips.length = 0;
    this.moving.clear();
  }

  clear() {
    this.playing?.finish();
    this.playing = undefined;
    this.clearDebris();
    for (const binding of this.bindings) binding.clear();
    this.bindings = [];
  }
}
