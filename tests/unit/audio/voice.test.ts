import { describe, expect, it } from 'vitest';
import { syllableTimes, voiceFor } from '../../../src/audio/voice';
import pumpHouse from '../../fixtures/pump-house.json';
import { caseSchema } from '../../../src/case/schema';

describe('English dialogue blips', () => {
  it.each([
    ['', 0], ['… — !', 0], ["It's locked.", 2], ['The table settled.', 5],
    ['Quiet water.', 4], ['I counted seven fallen rafters.', 9],
  ])('gives %j one onset per spoken syllable', (line, count) => {
    const times = syllableTimes(line);
    expect(times).toHaveLength(count);
    expect(times.every((time, i) => i === 0 ? time === 0 : time > times[i - 1])).toBe(true);
  });

  it('leaves more space after a full stop', () => {
    expect(syllableTimes('Salt. Wind.')[1]).toBeGreaterThan(syllableTimes('Salt wind')[1]);
  });

  it('reads the active figure and keeps unlisted voices stable across lines', () => {
    const cast = caseSchema.parse(pumpHouse).characters;
    expect(voiceFor(cast, 'keeper')).toEqual(cast[0].figure.voice);
    expect(voiceFor([], 'raker')).toEqual(voiceFor([], 'raker'));
    expect(voiceFor([], 'raker')).not.toEqual(voiceFor([], 'potter'));
  });
});

it('voices every Han character and pauses at each Chinese punctuation mark', () => {
  const plain = syllableTimes('盐暴');
  expect(plain).toHaveLength(2);
  for (const punctuation of '，。？！、：；') {
    const times = syllableTimes('盐' + punctuation + '暴');
    expect(times).toHaveLength(2);
    expect(times[1]).toBeGreaterThan(plain[1]);
  }
  expect(syllableTimes('盐场里有𠀀')).toHaveLength(5);
});

it('keeps the English vowel pulse, word spacing and comma pause', () => {
  const times = syllableTimes('The quiet, house.');
  expect(times).toHaveLength(4);
  [0, 0.135, 0.243, 0.473].forEach((onset, i) => expect(times[i]).toBeCloseTo(onset, 9));
});
