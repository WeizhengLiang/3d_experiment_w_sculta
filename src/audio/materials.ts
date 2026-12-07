import type { GameEvents } from '../core/events';
import type { MaterialKind } from '../core/system';

export type Strike = 'impact' | GameEvents['break']['kind'];

// Frequencies and decay times of the two main resonances, plus the contact noise.
const bodies = {
  clay:  { low: 175, high: 410, decay: 0.058, ring: 0.34, grit: 0.38, cutoff: 1800 },
  wood:  { low: 290, high: 745, decay: 0.047, ring: 0.60, grit: 0.32, cutoff: 2300 },
  metal: { low: 530, high: 1367, decay: 0.099, ring: 0.83, grit: 0.17, cutoff: 4200 },
  salt:  { low: 680, high: 1590, decay: 0.035, ring: 0.45, grit: 1.25, cutoff: 5100 },
  cloth: { low: 112, high: 223, decay: 0.048, ring: 0.09, grit: 1.16, cutoff: 1150 },
} satisfies Record<MaterialKind, object>;

export function strikeBuffer(ctx: BaseAudioContext, material: MaterialKind, kind: Strike) {
  const body = bodies[material];
  const duration = Math.min(0.42, Math.max(0.2, body.decay * 5));
  const buffer = ctx.createBuffer(1, Math.ceil(duration * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const noiseRate = 1 - Math.exp(-2 * Math.PI * body.cutoff / ctx.sampleRate);
  const pitch = kind === 'cut' ? 1.22 : 1;
  const bodyLevel = material === 'cloth' ? 0.42 : material === 'salt' ? 0.58 : 1;
  let filtered = 0;
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate;
    const angle = 2 * Math.PI * pitch * t;
    // A snap has a second fracture transient. A cut has a longer noisy scrape.
    const fracture = kind === 'snap' && t >= 0.024 ? 0.8 * Math.exp(-(t - 0.024) / 0.025) : 0;
    const noiseEnv = Math.exp(-t / (kind === 'cut' ? 0.065 : 0.024)) + fracture;
    filtered += noiseRate * (Math.random() * 2 - 1 - filtered);
    const grains = material === 'salt' ? 0.52 + 0.48 * Math.cos(angle * 52) ** 2 : 1;
    const bodyEnv = Math.exp(-t / body.decay);
    const resonance = Math.sin(angle * body.low) + body.ring * bodyEnv * Math.sin(angle * body.high);
    const attack = Math.min(1, t / 0.0025);
    const tail = Math.min(1, (data.length - 1 - i) / (0.015 * ctx.sampleRate));
    data[i] = attack * tail * (bodyLevel * resonance * bodyEnv + 2.6 * body.grit * grains * filtered * noiseEnv);
  }
  return buffer;
}
