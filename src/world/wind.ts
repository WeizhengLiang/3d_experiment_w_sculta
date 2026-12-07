import type { Vec3 } from '../core/events';
import type { WindField } from '../core/system';

function seedAngle(seed: string) {
  let bits = 2166136261;
  for (let i = 0; i < seed.length; i++) bits = Math.imul(bits ^ seed.charCodeAt(i), 16777619);
  return (bits >>> 0) * (2 * Math.PI / 2 ** 32);
}

export class StormWind implements WindField {
  direction: Vec3 = [0, 0, 0];
  intensity = 0;
  // A gust lane is perpendicular to the wind. A grain stays in its lane as it travels.
  private wave: Vec3 = [0, 0, 0];
  private angle = 0;
  travel = 0;
  private speed = 0;

  reset(direction: Vec3, seed: string) {
    const [x, y, z] = direction;
    const length = Math.hypot(x, y, z) || 1;
    this.direction = [x / length, y / length, z / length];
    const horizontal = Math.hypot(x, z);
    this.wave = horizontal ? [0.9 * z / horizontal, 0, -0.9 * x / horizontal] : [0.9, 0, 0];
    this.angle = seedAngle(seed);
    this.travel = 0;
    this.advance(0, 0, 0);
  }

  advance(time: number, intensity: number, stepS: number) {
    this.travel += this.speed * stepS;
    this.intensity = intensity;
    this.speed = 3.8 * intensity * (1 + 0.25 * Math.sin(time * 1.7 + this.angle));
  }

  laneGain(x: number, z: number) {
    return 1 + 0.32 * Math.sin(x * this.wave[0] + z * this.wave[2] + this.angle);
  }

  sample(p: Vec3, out: Vec3 = [0, 0, 0]): Vec3 {
    const speed = this.speed * this.laneGain(p[0], p[2]);
    out[0] = this.direction[0] * speed;
    out[1] = this.direction[1] * speed;
    out[2] = this.direction[2] * speed;
    return out;
  }
}
