import { z } from 'zod';
import { boxSchema, breakSchema, poseSchema } from '../../src/physics/track';

const hulls = z.array(z.array(z.number()).min(12).refine(p => p.length % 3 === 0)).min(1);
export const sceneSchema = z.object({
  frameCount: z.int().positive(),
  wind: z.object({
    seed: z.string(), direction: z.tuple([z.number(), z.number(), z.number()]), intensity: z.number().nonnegative(),
    startFrame: z.int().nonnegative(), endFrame: z.int().nonnegative(),
  }),
  solids: z.array(z.object({ id: z.string(), hulls })),
  breaks: z.array(breakSchema.extend({ pieces: z.array(boxSchema.extend({ pose: poseSchema, hulls })).min(1) })),
});
