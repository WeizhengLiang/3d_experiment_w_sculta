import { Context, OfflineContext, Synth } from 'tone';

export type ScorePhase = 'calm' | 'storm' | 'after';

// Notes are semitones above D. Keep the same tonal centre through the collapse.
const phrases = {
  calm:  { scale: [0, 2, 4, 7, 9], bass: [0, -5, -3, -5], beat: 0.84, gate: 0.45, velocity: 0.65 },
  storm: { scale: [0, 1, 3, 5, 7], bass: [0, -2, -4, -2], beat: 0.36, gate: 0.19, velocity: 0.84 },
  after: { scale: [4, 7, 9, 12, 14], bass: [-5, -3, -5, 0], beat: 1.08, gate: 0.65, velocity: 0.55 },
};

export class Score {
  private readonly clock: Context;
  private readonly pluck: Synth;
  private readonly bass: Synth;
  private next = 0;
  private beat = 0;
  private degree = 2;
  private phase?: ScorePhase;

  constructor(raw: AudioContext | OfflineAudioContext, output: GainNode,
              private readonly random = Math.random) {
    this.clock = raw instanceof OfflineAudioContext ? new OfflineContext(raw) : new Context(raw);
    this.pluck = new Synth({
      context: this.clock, volume: -16, oscillator: { type: 'triangle' },
      envelope: { attack: 0.018, decay: 0.17, sustain: 0.2, release: 0.25 },
    }).connect(output);
    this.bass = new Synth({
      context: this.clock, volume: -21, oscillator: { type: 'sine' },
      envelope: { attack: 0.09, decay: 0.28, sustain: 0.6, release: 0.35 },
    }).connect(output);
  }

  schedule(phase: ScorePhase, until: number) {
    const phrase = phrases[phase];
    // Skip missed beats on tab restore. Only the look-ahead window is committed.
    this.next = Math.max(this.next, this.clock.immediate() + 0.005);
    if (phase !== this.phase) {
      this.beat = 0;
      this.phase = phase;
    }
    while (this.next < until) {
      const step = this.random() < 0.5 ? -1 : 1;
      this.degree = (this.degree + step + phrase.scale.length) % phrase.scale.length;
      if (this.beat % 4 !== 3 || this.random() < 0.4) {
        const hz = 293.66 * 2 ** (phrase.scale[this.degree] / 12);
        this.pluck.triggerAttackRelease(hz, phrase.gate, this.next, phrase.velocity);
      }
      if (this.beat % 4 === 0) {
        const root = phrase.bass[Math.floor(this.beat / 4) % phrase.bass.length];
        this.bass.triggerAttackRelease(146.83 * 2 ** (root / 12), phrase.beat * 2.4, this.next, 0.72);
      }
      this.next += phrase.beat;
      this.beat++;
    }
  }

  dispose() {
    this.pluck.dispose();
    this.bass.dispose();
    this.clock.dispose();
  }
}
