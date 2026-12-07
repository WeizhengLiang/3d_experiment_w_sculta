const FRAMES_PER_SECOND = 60;

export class Clock {
  private remainder = 0;
  private scale = 1;
  private paused = false;

  constructor(private readonly onStep?: (seconds: number) => void) {}

  get timeScale() { return this.scale; }
  set timeScale(value: number) {
    if (!Number.isFinite(value) || value < 0) throw new RangeError('Expected a non-negative finite time scale');
    this.scale = value;
  }

  pause() { this.paused = true; }
  resume() { this.paused = false; }

  /** Advance by wall seconds and return the interpolation fraction for rendering. */
  advance(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Expected non-negative finite seconds');
    if (!this.paused) {
      this.remainder += seconds * this.scale * FRAMES_PER_SECOND;
      const frames = Math.floor(this.remainder);
      this.remainder -= frames;
      this.step(frames);
    }
    return this.remainder;
  }

  step(frames: number) {
    if (!Number.isSafeInteger(frames) || frames < 0) throw new RangeError('Expected a whole number of frames');
    for (let i = 0; i < frames; i++) this.onStep?.(1 / FRAMES_PER_SECOND);
  }
}
