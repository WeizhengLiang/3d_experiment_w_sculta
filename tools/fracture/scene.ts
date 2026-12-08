import { z } from 'zod';
import { boxSchema, breakSchema, poseSchema } from '../../src/physics/track';

const hulls = z.array(z.array(z.number()).min(12).refine(p => p.length % 3 === 0)).min(1);
export const sceneSchema = z.object({
  frameCount: z.int().positive(),
  contactFrequencyHz: z.number().positive().default(600),
  wind: z.object({
    seed: z.string(), direction: z.tuple([z.number(), z.number(), z.number()]), intensity: z.number().nonnegative(),
    startFrame: z.int().nonnegative(), endFrame: z.int().nonnegative(),
  }),
  // A surviving lashing briefly loads the frame when its opposite support fails.
  pulls: z.array(z.object({
    piece: z.string(), startFrame: z.int().nonnegative(), endFrame: z.int().positive(),
    at: z.tuple([z.number(), z.number(), z.number()]), anchor: z.tuple([z.number(), z.number(), z.number()]),
    newtons: z.number().positive(),
  })).default([]),
  solids: z.array(z.object({ id: z.string(), hulls })),
  breaks: z.array(breakSchema.extend({
    // Windblown deposits enter the collision world when the settle phase begins.
    arrives: z.boolean().optional(),
    pieces: z.array(boxSchema.extend({
      pose: poseSchema, hulls,
      shape: z.enum(['spoked-wheel', 'axle', 'open-frame', 'rope']).optional(),
      anchored: z.boolean().optional(),
    })).min(1),
  })),
});
