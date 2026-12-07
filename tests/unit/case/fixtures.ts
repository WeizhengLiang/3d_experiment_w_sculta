import { caseSchema } from '../../../src/case/schema';
import pumpHouse from '../../fixtures/pump-house.json';

export function fairCase() {
  const sample = caseSchema.parse(pumpHouse);
  return {
    ...sample,
    clues: [
      { ...sample.clues[0], requires: ['salt'] },
      { ...sample.clues[0], id: 'salt', objectId: 'porch', titleId: 'salt.title', textId: 'salt.text' },
    ],
    statements: [{ ...sample.statements[0], unlockedBy: ['salt'], contradictedBy: ['latch'] }],
    causes: [
      ...sample.causes,
      { id: 'keeper', textId: 'cause.keeper', supportedBy: ['salt'], ruledOutBy: ['latch'] },
    ],
    feedback: [...sample.feedback, { id: 'retry', textId: 'feedback.retry' }],
  };
}

export const strings = {
  'case.pump.title': 'Pump house', 'case.pump.intro': 'The pump door fell in the storm.',
  'clue.latch': 'Door latch', 'clue.latch.text': 'Salt coats the inside of the open latch.',
  'salt.title': 'Salt layer', 'salt.text': 'A fresh layer covers the porch.',
  'character.keeper': 'The keeper', 'statement.locked': 'The latch was closed the whole time.',
  'cause.wind': 'The wind caught the open door.', 'cause.keeper': 'The keeper forced the closed door.',
  'feedback.correct': 'That explains the open latch.', 'feedback.retry': 'Look at the latch again.',
};
