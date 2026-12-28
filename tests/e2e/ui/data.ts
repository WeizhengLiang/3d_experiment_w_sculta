import strings from '../../../content/strings/en.json' with { type: 'json' };
import pump from '../../fixtures/pump-house.json';
import { caseSchema } from '../../../src/case/schema';
import { makeCaseText } from '../../../src/ui/case-text';

export const data = caseSchema.parse({
  ...pump,
  clues: [...pump.clues, { ...pump.clues[0], id: 'hidden', titleId: 'hidden.title' }],
  statements: [...pump.statements, { ...pump.statements[0], id: 'secret', textId: 'secret.line' }],
  causes: [...pump.causes, { ...pump.causes[0], id: 'flood', textId: 'cause.flood' }],
  feedback: [...pump.feedback, { id: 'retry', textId: 'feedback.retry' }],
});

export const caseText = makeCaseText([data], {
  // The shipped introduction, so the layout checks measure a real length.
  'case.pump.title': 'The pump house', 'case.pump.intro': strings['pump.intro'],
  'clue.latch': 'Broken latch', 'clue.latch.text': 'The brass tongue is bent towards the door.',
  'character.keeper': 'Mara', 'statement.locked': 'I locked the pump house before the wind came.',
  'cause.wind': 'Wind pressure', 'cause.flood': 'Rising water',
  'feedback.correct': 'The latch gave way under the wind.',
  'feedback.retry': 'Look again at the bent brass.',
  'hidden.title': 'Hidden object', 'secret.line': 'Unheard testimony',
});
