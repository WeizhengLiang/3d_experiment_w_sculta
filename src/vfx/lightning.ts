// Track visible strike onsets in wall time so fast-forward and replay respect the flash limit.
export class Lightning {
  private lastStartMs = -Infinity;
  private strike = -1;
  private visible = false;

  brightness(seconds: number, charged: boolean, flashLimit: boolean, nowMs: number) {
    if (!charged || flashLimit) {
      this.strike = -1;
      return charged ? 0.18 : 0;
    }
    const strike = Math.floor(seconds / 3.1);
    const age = seconds - strike * 3.1;
    if (strike !== this.strike) {
      this.strike = strike;
      this.visible = age < 0.14 && nowMs - this.lastStartMs >= 500;
      if (this.visible) this.lastStartMs = nowMs;
    }
    return this.visible ? 1.8 * Math.max(0, 1 - age / 0.14) : 0;
  }
}
