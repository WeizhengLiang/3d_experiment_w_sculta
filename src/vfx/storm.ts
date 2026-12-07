import type { Case } from '../case/schema';
import type { GameEvents } from '../core/events';
import type { StormWind } from '../world/wind';

export type StormCase = { id: string; storm: Pick<Case['storm'], 'durationS' | 'windDir' | 'strength'> };
type PhaseEvent = GameEvents['storm:phase'];

const phases = [
  { phase: 'calm', fraction: 0, intensity: 0.08 },
  { phase: 'build', fraction: 0.15, intensity: 0.48 },
  { phase: 'peak', fraction: 0.45, intensity: 1 },
  { phase: 'settle', fraction: 0.70, intensity: 0.28 },
  { phase: 'after', fraction: 1, intensity: 0 },
] as const;

export class Storm {
  private active?: StormCase;
  private frame = 0;
  private index = 0;
  time = 0;

  constructor(readonly wind: StormWind, private emit: (event: PhaseEvent) => void) {}

  get caseId() { return this.active?.id; }
  get phase() { return this.active ? phases[this.index].phase : 'after'; }

  start(weather: StormCase) {
    this.active = weather;
    this.index = this.frame = this.time = 0;
    this.wind.reset(weather.storm.windDir, weather.id);
    this.enterPhase(0);
  }

  step(stepS: number) {
    if (!this.active || this.phase === 'after') return;
    this.time = ++this.frame * stepS;
    this.wind.advance(this.time, this.wind.intensity, stepS);
    const fraction = this.time / this.active.storm.durationS;
    while (this.index + 1 < phases.length && fraction >= phases[this.index + 1].fraction) {
      this.enterPhase(this.index + 1);
    }
  }

  stop() {
    if (this.phase !== 'after') this.enterPhase(phases.length - 1);
    this.active = undefined;
  }

  private enterPhase(index: number) {
    if (!this.active) return;
    this.index = index;
    const { phase, intensity } = phases[index];
    this.wind.advance(this.time, intensity * this.active.storm.strength, 0);
    this.emit({ caseId: this.active.id, phase, intensity: this.wind.intensity });
  }
}
