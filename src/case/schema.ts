import { z } from 'zod';

const id = z.string().min(1);
const ids = z.array(id);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
export const figureSchema = z.object({
  modelUrl: id,
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  voice: z.object({ pitch: z.number().min(0.5).max(2), timbre: z.enum(['round', 'reedy', 'gravel', 'bright']) }),
  idle: z.enum(['sway', 'fidget', 'still']),
});
export type FigureSpec = z.infer<typeof figureSchema>;

const linkSchema = z.object({ statementId: id, clueId: id });
export type Link = z.infer<typeof linkSchema>;
export type CaseView = {
  caseId: string;
  clues: { id: string; found: boolean }[];
  statements: { id: string; characterId: string; unlocked: boolean; heard: boolean }[];
  causes: { id: string }[];
  solved: boolean;
};
export type DeductionResult = { correct: boolean; feedbackId: string; wrongLinks: Link[] };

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
  answer: z.object({ causeId: id, links: z.array(linkSchema) }),
  feedback: z.array(z.object({ id, textId: id })),
});
export type Case = z.infer<typeof caseSchema>;
