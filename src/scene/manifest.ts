import { z } from 'zod';

const id = z.string().min(1);
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const dimensions = z.tuple([z.number().positive(), z.number().positive()]);
const model = z.object({
  id, url: id, at: vec3, rotDeg: vec3,
  material: z.enum(['clay', 'wood', 'metal', 'salt', 'cloth']),
  breakable: z.object({ piecesUrl: id, kind: z.enum(['snap', 'cut']) }).optional(),
  clickable: z.boolean().optional(),
});

export const dioramaSchema = z.object({
  id, sizeM: dimensions,
  models: z.array(model).refine(models => new Set(models.map(m => m.id)).size === models.length,
    'Model IDs must be unique'),
  camera: z.object({
    target: vec3, distance: z.number().positive(), pitchDeg: z.number().min(-90).max(90),
    yawDeg: z.number(), orbitLimitDeg: z.number().nonnegative(), zoom: dimensions,
  }).refine(({ distance, zoom: [min, max] }) => min <= distance && distance <= max,
    'Camera distance must be within the ordered zoom range'),
  light: z.enum(['calm', 'storm', 'dusk']),
});
