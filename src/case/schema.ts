import { z } from 'zod';

const id = z.string().min(1);
const ids = z.array(id);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
// Figure fields belong to the diorama/character stream. Preserve its JSON specification.
const figureSchema = z.record(id, z.json());
export type FigureSpec = z.infer<typeof figureSchema>;

export const caseSchema = z.object({
  id, title: id, dioramaId: id, introTextId: id,
  storm: z.object({
    durationS: z.number().positive(), windDir: vec3, strength: z.number().nonnegative(), trackUrl: id,
  }),
  clues: z.array(z.object({
    id, objectId: id, titleId: id, textId: id,
    kind: z.enum(['fall', 'break', 'layer', 'object']), requires: ids.optional(),
  })),
  characters: z.array(z.object({ id, nameId: id, figure: figureSchema })),
  statements: z.array(z.object({ id, characterId: id, textId: id, unlockedBy: ids.optional() })),
  causes: z.array(z.object({ id, textId: id, supportedBy: ids, ruledOutBy: ids })),
  answer: z.object({ causeId: id, links: z.array(z.object({ statementId: id, clueId: id })) }),
  feedback: z.array(z.object({ id, textId: id })),
});
export type Case = z.infer<typeof caseSchema>;
