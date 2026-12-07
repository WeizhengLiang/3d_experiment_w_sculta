import { z } from 'zod';
import { caseSchema } from '../schema';

// Keep independent evidence on the statement when parsing authored JSON.
// Once Foundation adds contradictedBy to caseSchema, this extension can go away.
export const authoredCaseSchema = caseSchema.extend({
  statements: z.array(caseSchema.shape.statements.element.extend({
    contradictedBy: z.array(caseSchema.shape.clues.element.shape.id).optional(),
  })),
});
export type AuthoredCase = z.infer<typeof authoredCaseSchema>;
