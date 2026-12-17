import type { Case, FigureSpec } from '../case/schema';

export function voiceFor(cast: Case['characters'], id: string): FigureSpec['voice'] {
  const character = cast.find(character => character.id === id);
  if (character) return character.figure.voice;
  // Unauthored speakers keep the same register and colour between lines and sessions.
  let hash = 0;
  for (const letter of id) hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0;
  const timbres = ['round', 'reedy', 'gravel', 'bright'] as const;
  return { pitch: 0.8 + (hash % 61) / 100, timbre: timbres[hash % timbres.length] };
}

const irregular = new Map(Object.entries({
  quiet: 2, hour: 1, our: 1, every: 2, everything: 3, people: 2, business: 2,
  once: 1, one: 1, two: 1, fire: 1, house: 1, houses: 2, eye: 1, eyes: 1,
}));

function syllables(word: string) {
  const known = irregular.get(word);
  if (known) return known;
  const stem = word.replace(/'/g, '').replace(/([^aeioul])le[ds]?$/, '$1al')
    .replace(/([^td])ed$/, '$1').replace(/([^csxzgh])es$/, '$1')
    .replace(/e$/, '')
    .replace(/ia|io(?!n)/g, 'i-a');
  return Math.max(1, stem.match(/[aeiouy]+/g)?.length ?? 0);
}

// Han characters carry one syllable each. English words keep their vowel-group timing.
export function syllableTimes(text: string): number[] {
  const times: number[] = [];
  let time = 0;
  for (const token of text.toLowerCase().replaceAll('’', "'").match(/[a-z]+(?:'[a-z]+)*|\p{Script=Han}|[.!?,;:—…，。？！、：；]+/gu) ?? []) {
    if (/\p{Script=Han}/u.test(token)) {
      times.push(time);
      time += 0.108;
      continue;
    }
    if (!/^[a-z]/.test(token)) {
      time += /[.!?…。？！]/.test(token) ? 0.19 : 0.095;
      continue;
    }
    const count = syllables(token);
    for (let i = 0; i < count; i++) {
      times.push(time);
      time += 0.108;
    }
    time += 0.027;
  }
  return times;
}

const harmonics: Record<FigureSpec['voice']['timbre'], readonly number[]> = {
  round: [1, 0.28, 0.09],
  reedy: [0.7, 0.08, 0.46, 0, 0.22],
  gravel: [0.85, 0.48, 0.22, 0.1],
  bright: [0.7, 0.55, 0.11, 0.32, 0.14],
};

export function blip(ctx: BaseAudioContext, { pitch, timbre }: FigureSpec['voice']) {
  const buffer = ctx.createBuffer(1, Math.ceil(0.084 * ctx.sampleRate), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  const partials = harmonics[timbre];
  for (let i = 0; i < data.length; i++) {
    const t = i / ctx.sampleRate;
    const phase = 2 * Math.PI * pitch * (174 * t - 155 * t * t);
    const envelope = Math.sin(Math.PI * i / (data.length - 1)) ** 1.5;
    let sample = 0;
    for (let h = 0; h < partials.length; h++) sample += partials[h] * Math.sin((h + 1) * phase);
    if (timbre === 'gravel') sample *= 0.72 + 0.28 * Math.sin(phase / 2);
    data[i] = 0.16 * sample * envelope;
  }
  return buffer;
}
