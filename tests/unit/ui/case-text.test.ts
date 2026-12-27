import { describe, expect, it } from 'vitest';
import { caseText } from '../../e2e/ui/data';

describe('case copy', () => {
  it('resolves evidence, speakers, causes and feedback through the authored text ids', () => {
    const copy = caseText('pump-house');
    expect(copy.title).toBe('The pump house');
    expect(copy.intro).toMatch(/Watch the joint above the wheel\.$/);
    expect(copy.clue('latch')).toEqual({ title: 'Broken latch', text: 'The brass tongue is bent towards the door.' });
    expect(copy.speaker('keeper')).toBe('Mara');
    expect(copy.statement('locked')).toMatch(/I locked/);
    expect(copy.cause('wind')).toBe('Wind pressure');
    expect(copy.feedback('retry')).toBe('Look again at the bent brass.');
  });
});
