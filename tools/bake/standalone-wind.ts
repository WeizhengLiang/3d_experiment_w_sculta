import type { Vec3 } from '../../src/core/events';
import type { WindField } from '../../src/core/system';

export const laneAmplitude = 0.32;

function seedAngle(seed: string) {
  let bits = 2166136261;
  for (let i = 0; i < seed.length; i++) bits = Math.imul(bits ^ seed.charCodeAt(i), 16777619);
  return (bits >>> 0) * (2 * Math.PI / 2 ** 32);
}

export class StormWind implements WindField {
  direction: Vec3 = [0, 0, 0];
  intensity = 0;
  // A gust lane is perpendicular to the wind. A grain stays in its lane as it travels.
  wave: Vec3 = [0, 0, 0];
  angle = 0;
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
    this.intensity = intensity;
    this.speed = 3.8 * intensity * (1 + 0.25 * Math.sin(time * 1.7 + this.angle));
    this.travel += this.speed * stepS;
  }

  sample(p: Vec3, out: Vec3 = [0, 0, 0]): Vec3 {
    const lane = p[0] * this.wave[0] + p[2] * this.wave[2] + this.angle;
    const speed = this.speed * (1 + laneAmplitude * Math.sin(lane));
    out[0] = this.direction[0] * speed;
    out[1] = this.direction[1] * speed;
    out[2] = this.direction[2] * speed;
    return out;
  }
}
