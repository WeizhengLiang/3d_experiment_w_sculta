import type { ZZFX } from 'zzfx';
import type { FigureSpec } from '../case/schema';
import type { Settings } from '../core/settings';
import type { AudioService, MaterialKind } from '../core/system';
import { strikeBuffer, type Strike } from './materials';
import { blip, syllableTimes } from './voice';

type UiSound = Parameters<AudioService['ui']>[0];
type Volumes = Settings['volumes'];

// ZzFX volume, randomness, Hz, attack, hold, release, shape, curve, slide.
const uiCues: Record<UiSound, number[]> = {
  hover:  [0.095, 0, 460, 0.003, 0.008, 0.052, 0, 1, 0.18],
  select: [0.13, 0, 520, 0.004, 0.018, 0.086, 1, 1, 2.5],
  back:   [0.12, 0, 370, 0.005, 0.012, 0.092, 1, 1, -2.0],
  note:   [0.13, 0, 660, 0.008, 0.018, 0.146, 0, 1, 0, 0, 165, 0.066],
};

export class Mixer {
  readonly music: GainNode;
  private readonly buses: Record<keyof Volumes, GainNode>;
  private readonly ceiling: WaveShaperNode;
  private readonly wind: AudioBufferSourceNode;
  private readonly windFilter: BiquadFilterNode;
  private readonly gust: OscillatorNode;
  private readonly windGain: GainNode;
  private readonly pan: StereoPannerNode;
  private lastPan = 0;
  private readonly knocks = new Set<AudioBufferSourceNode>();
  private readonly speech = new Set<AudioBufferSourceNode>();
  private readonly clicks = new Set<AudioBufferSourceNode>();
  private readonly buffers = new Map<string, AudioBuffer>();

  constructor(private readonly ctx: BaseAudioContext, volumes: Volumes,
              private readonly zzfx: Pick<typeof ZZFX, 'buildSamples' | 'sampleRate'>) {
    this.music = ctx.createGain();
    const master = ctx.createGain();
    this.buses = { master, music: this.music, effects: ctx.createGain(), voice: ctx.createGain() };
    for (const bus of ['effects', 'voice', 'music'] as const) this.buses[bus].connect(master);
    for (const bus of ['master', 'effects', 'voice', 'music'] as const) this.buses[bus].gain.value = volumes[bus];

    // Unity below 0.7. A soft knee on the summed stereo signal catches simultaneous transients.
    this.ceiling = ctx.createWaveShaper();
    this.ceiling.curve = Float32Array.from({ length: 1025 }, (_, i) => {
      const x = i / 512 - 1;
      const level = Math.abs(x);
      return level <= 0.7 ? x : Math.sign(x) * (0.7 + 0.18 * Math.tanh((level - 0.7) / 0.18));
    });
    master.connect(this.ceiling).connect(ctx.destination);

    this.wind = ctx.createBufferSource();
    const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 4.73), ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    this.wind.buffer = noise;
    this.wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 410;
    this.windFilter.Q.value = 0.38;
    // Slow changes in the filter colour give the steady noise bed a gust between phase events.
    this.gust = ctx.createOscillator();
    this.gust.frequency.value = 0.17;
    const cents = ctx.createGain();
    cents.gain.value = 235;
    this.gust.connect(cents).connect(this.windFilter.detune);
    this.gust.start();
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    this.pan = ctx.createStereoPanner();
    this.wind.connect(this.windFilter).connect(this.windGain).connect(this.pan).connect(this.buses.effects);
    this.wind.start();
  }

  setVolumes(volumes: Volumes) {
    for (const bus of ['master', 'effects', 'voice', 'music'] as const) {
      this.buses[bus].gain.setTargetAtTime(volumes[bus], this.ctx.currentTime, 0.012);
    }
  }

  setStormIntensity(value: number) {
    const level = Math.max(0, Math.min(1, value));
    this.windFilter.frequency.setTargetAtTime(410 + 1230 * level, this.ctx.currentTime, 0.12);
    this.windGain.gain.setTargetAtTime(0.52 * level, this.ctx.currentTime, 0.14);
  }

  setPan(value: number) {
    if (Math.abs(value - this.lastPan) < 0.001) return;
    this.lastPan = value;
    this.pan.pan.setTargetAtTime(value, this.ctx.currentTime, 0.04);
  }

  strike(material: MaterialKind, speed: number, kind: Strike) {
    if (speed <= 0 || this.knocks.size >= 12) return false;
    const buffer = this.cached(material + kind, () => strikeBuffer(this.ctx, material, kind));
    const gain = this.ctx.createGain();
    gain.gain.value = Math.min(1, speed / 9) ** 0.72 * (kind === 'impact' ? 0.22 : 0.28);
    gain.connect(this.buses.effects);
    this.play(buffer, gain, this.knocks, this.ctx.currentTime, 0.96 + Math.random() * 0.08, gain);
    return true;
  }

  ui(sound: UiSound) {
    const buffer = this.cached(sound, () => {
      const samples = this.zzfx.buildSamples(...uiCues[sound]);
      const buffer = this.ctx.createBuffer(1, samples.length, this.zzfx.sampleRate);
      buffer.getChannelData(0).set(samples);
      return buffer;
    });
    this.play(buffer, this.buses.effects, this.clicks);
  }

  voice(profile: FigureSpec['voice'], text: string) {
    this.stopSpeech();
    const buffer = this.cached(profile.timbre + profile.pitch, () => blip(this.ctx, profile));
    const now = this.ctx.currentTime;
    syllableTimes(text).forEach((t, index) => {
      this.play(buffer, this.buses.voice, this.speech, now + t, 1 + 0.045 * Math.sin(index * 2));
    });
  }

  stopSpeech() {
    for (const source of this.speech) source.stop();
    this.speech.clear();
  }

  private cached(key: string, make: () => AudioBuffer) {
    let buffer = this.buffers.get(key);
    if (!buffer) {
      buffer = make();
      this.buffers.set(key, buffer);
    }
    return buffer;
  }

  private play(buffer: AudioBuffer, output: GainNode, active: Set<AudioBufferSourceNode>,
               at = this.ctx.currentTime, rate = 1, transientGain?: GainNode) {
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(output);
    active.add(source);
    source.onended = () => {
      active.delete(source);
      source.disconnect();
      transientGain?.disconnect();
    };
    source.start(at);
  }

  dispose() {
    this.stopSpeech();
    for (const source of [...this.knocks, ...this.clicks]) source.stop();
    this.wind.stop();
    this.wind.disconnect();
    this.gust.stop();
    this.gust.disconnect();
    this.windFilter.disconnect();
    this.windGain.disconnect();
    this.pan.disconnect();
    Object.values(this.buses).forEach(bus => bus.disconnect());
    this.ceiling.disconnect();
    this.buffers.clear();
  }
}
