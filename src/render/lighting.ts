import { Color, DirectionalLight, HemisphereLight, MathUtils, Vector3 } from 'three/webgpu';
import { mix, mx_noise_float, positionWorldDirection, uniform, vec3 } from 'three/tsl';
import type { LookService } from '../core/system';

type Preset = Parameters<LookService['setLight']>[0];

function palette(key: number, sky: number, bounce: number, zenith: number, horizon: number, wall: number) {
  return {
    key: new Color(key), sky: new Color(sky), bounce: new Color(bounce),
    zenith: new Color(zenith), horizon: new Color(horizon), wall: new Color(wall),
  };
}

const presets = {
  calm: {
    colors: palette(0xffead0, 0xfff5df, 0xb59375, 0x88b1c2, 0xefdbb5, 0xaf9f88),
    sun: new Vector3(-4, 7, 4), keyPower: 2.65, fillPower: 1.35,
  },
  storm: {
    colors: palette(0xcbdce1, 0xbdcace, 0x9d8171, 0x637786, 0xd4be9a, 0x514f58),
    sun: new Vector3(-6, 4, -2), keyPower: 1.55, fillPower: 1.05,
  },
  dusk: {
    colors: palette(0xffb173, 0xe6ccca, 0xb59184, 0x928eac, 0xf4c49d, 0x83707b),
    sun: new Vector3(-6, 3.4, 3), keyPower: 2.8, fillPower: 1.25,
  },
} satisfies Record<Preset, object>;

const channels = ['key', 'sky', 'bounce', 'zenith', 'horizon', 'wall'] as const;

export class LookLighting {
  private readonly colors = palette(0, 0, 0, 0, 0, 0);
  private readonly from = palette(0, 0, 0, 0, 0, 0);
  private readonly fromSun = new Vector3();
  private fromKey = 0;
  private fromFill = 0;
  private elapsed = 0;
  private duration = 0;
  private target = presets.dusk;
  readonly background;

  constructor(private readonly key: DirectionalLight, private readonly fill: HemisphereLight) {
    const { colors } = this;
    const dir = positionWorldDirection;
    const elevation = dir.y;
    // A low painted horizon stays in view behind a downward-looking miniature camera.
    const azimuth = dir.xz;
    const billows = mx_noise_float(azimuth.mul(10))
      .add(mx_noise_float(azimuth.mul(27)).mul(0.32))
      .add(mx_noise_float(azimuth.mul(73)).mul(0.12));
    const wallTop = billows.mul(0.05).sub(0.345);
    const belowCrest = wallTop.sub(elevation);
    const haze = uniform(colors.horizon);
    const sky = mix(haze, uniform(colors.zenith), elevation.smoothstep(-0.385, -0.195));
    const folds = mx_noise_float(dir.mul(vec3(33, 14, 33)))
      .add(mx_noise_float(dir.mul(84)).mul(0.3));
    const bankDepth = belowCrest.smoothstep(-0.009, 0.052).mul(0.75).add(0.2);
    const dust = mix(haze, uniform(colors.wall), bankDepth.add(folds.mul(0.16)).saturate());
    const bank = belowCrest.smoothstep(-0.012, 0.009);
    const distance = elevation.smoothstep(-0.57, -0.405);
    this.background = mix(sky, mix(haze.mul(0.8), dust, distance), bank);
    this.setLight('dusk');
  }

  setLight(preset: Preset, blendS = 0) {
    this.target = presets[preset];
    this.duration = Math.max(0, blendS);
    this.elapsed = 0;
    for (const channel of channels) this.from[channel].copy(this.colors[channel]);
    this.fromSun.copy(this.key.position);
    this.fromKey = this.key.intensity;
    this.fromFill = this.fill.intensity;
    this.apply(this.duration > 0 ? 0 : 1);
  }

  advance(seconds: number) {
    if (this.elapsed >= this.duration) return;
    this.elapsed = Math.min(this.duration, this.elapsed + seconds);
    this.apply(MathUtils.smoothstep(this.elapsed, 0, this.duration));
  }

  private apply(t: number) {
    const { target, colors, key, fill } = this;
    for (const channel of channels) colors[channel].lerpColors(this.from[channel], target.colors[channel], t);
    key.color.copy(colors.key);
    key.position.lerpVectors(this.fromSun, target.sun, t);
    key.intensity = MathUtils.lerp(this.fromKey, target.keyPower, t);
    fill.color.copy(colors.sky);
    fill.groundColor.copy(colors.bounce);
    fill.intensity = MathUtils.lerp(this.fromFill, target.fillPower, t);
  }
}
