import { ZZFX } from 'zzfx';
import type { FigureSpec } from '../../../src/case/schema';
import { defaultSettings } from '../../../src/core/settings';
import type { AudioService, MaterialKind } from '../../../src/core/system';
import { Mixer } from '../../../src/audio/mixer';
import { Score, type ScorePhase } from '../../../src/audio/score';

type Category = 'wind' | 'impact' | 'break' | 'ui' | 'voice' | 'score' | 'mix';
const full = defaultSettings().volumes;
const materials: MaterialKind[] = ['clay', 'wood', 'metal', 'salt', 'cloth'];
const sounds: Parameters<AudioService['ui']>[0][] = ['hover', 'select', 'back', 'note'];
const timbres: FigureSpec['voice']['timbre'][] = ['round', 'reedy', 'gravel', 'bright'];
const phases: ScorePhase[] = ['calm', 'storm', 'after'];
const db = (amplitude: number) => 20 * Math.log10(amplitude);

async function render(seconds: number, play: (mixer: Mixer, ctx: OfflineAudioContext) => void | Score,
                      volumes = full) {
  const sampleRate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
  const mixer = new Mixer(ctx, volumes, ZZFX);
  const score = play(mixer, ctx);
  const buffer = await ctx.startRendering();
  const energy = [0, 0];
  let peak = 0;
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    for (const sample of buffer.getChannelData(channel)) {
      peak = Math.max(peak, Math.abs(sample));
      energy[channel] += sample * sample;
    }
  }
  mixer.dispose();
  score?.dispose();
  return { peak, rms: db(Math.sqrt((energy[0] + energy[1]) / (2 * buffer.length))),
    balance: 10 * Math.log10(energy[1] / energy[0]) };
}

function music(mixer: Mixer, ctx: OfflineAudioContext, phase: ScorePhase) {
  const score = new Score(ctx, mixer.music, () => 0.47);
  score.schedule(phase, ctx.length / ctx.sampleRate);
  return score;
}

function storm(mixer: Mixer) {
  mixer.setStormIntensity(1);
  for (let i = 0; i < 24; i++) mixer.strike(materials[i % 5], 10, i % 2 ? 'impact' : 'snap');
  mixer.ui('select');
  mixer.voice({ pitch: 1.1, timbre: 'reedy' }, 'Salt in the water.');
}

export async function renderCues() {
  const rows: { category: Category; cue: string; peak: number; rms: number }[] = [];
  async function measure(category: Category, cue: string, seconds: number, play: Parameters<typeof render>[1]) {
    const { peak, rms } = await render(seconds, play);
    rows.push({ category, cue, peak: db(peak), rms });
  }
  for (const level of [0.35, 1]) await measure('wind', String(level), 2, m => m.setStormIntensity(level));
  for (const material of materials) {
    for (const kind of ['impact', 'snap', 'cut'] as const) {
      await measure(kind === 'impact' ? 'impact' : 'break', material + ' ' + kind, 0.45, m => {
        m.strike(material, 7, kind);
      });
    }
  }
  for (const sound of sounds) await measure('ui', sound, 0.18, m => m.ui(sound));
  for (const timbre of timbres) await measure('voice', timbre, 0.65, m => {
    m.voice({ timbre, pitch: 1.1 }, 'Quiet water.');
  });
  for (const phase of phases) await measure('score', phase, 6, (m, c) => music(m, c, phase));
  await measure('mix', 'storm collapse', 1, (m, c) => { storm(m); return music(m, c, 'storm'); });
  await measure('mix', '12 simultaneous metal snaps', 0.45, m => {
    for (let i = 0; i < 24; ++i) m.strike('metal', 16, 'snap');
  });
  return rows;
}

export async function renderMuted() {
  const peaks: number[] = [];
  for (const bus of ['effects', 'voice', 'music', 'master'] as const) {
    const { peak } = await render(0.6, (m, c) => {
      if (bus === 'voice') m.voice({ timbre: 'round', pitch: 1 }, 'Salt');
      if (bus === 'master') storm(m);
      if (bus === 'master' || bus === 'music') return music(m, c, 'calm');
      if (bus === 'effects') { m.setStormIntensity(1); m.strike('salt', 8, 'cut'); m.ui('note'); }
    }, { ...full, [bus]: 0 });
    peaks.push(peak);
  }
  return peaks;
}

export async function changeSliders() {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, rate, rate);
  const mixer = new Mixer(ctx, full, ZZFX);
  mixer.ui('note');
  const change = ctx.suspend(0.25).then(() => {
    mixer.setVolumes({ ...full, effects: 0.5, master: 0.5 });
    return ctx.resume();
  });
  const replay = ctx.suspend(0.5).then(() => {
    mixer.ui('note');
    return ctx.resume();
  });
  const [buffer] = await Promise.all([ctx.startRendering(), change, replay]);
  mixer.dispose();
  const data = buffer.getChannelData(0);
  const middle = Math.floor(rate / 2);
  const before = Math.max(...data.subarray(0, middle));
  const after = Math.max(...data.subarray(middle));
  return after / before;
}

export async function renderDynamics() {
  const wind = (level: number, pan: number) => render(1, m => {
    m.setStormIntensity(level); m.setPan(pan);
  });
  const knock = (speed: number) => render(0.45, m => { m.strike('wood', speed, 'impact'); });
  let accepted = 0;
  await render(0.45, m => {
    for (let i = 0; i < 30; i++) if (m.strike('clay', 8, i % 2 ? 'cut' : 'impact')) accepted++;
  });
  return { breeze: (await wind(0.2, 0)).rms, gale: (await wind(1, 0)).rms,
    left: -(await wind(1, -0.99)).balance, right: (await wind(1, 0.99)).balance,
    soft: (await knock(1)).rms, hard: (await knock(9)).rms, accepted };
}
