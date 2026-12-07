import { z } from 'zod';

const id = z.string().min(1);
const frame = z.int().nonnegative();
const length = z.number().positive();
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
export const poseSchema = z.tuple([
  z.number(), z.number(), z.number(), z.number(), z.number(), z.number(), z.number(),
]).refine(([, , , x, y, z, w]) => Math.abs(x * x + y * y + z * z + w * w - 1) < 0.001, 'Expected a unit quaternion');

export const boxSchema = z.object({
  id, halfExtents: z.tuple([length, length, length]),
  // BoxGeometry group order: +X, -X, +Y, -Y, +Z, -Z.
  innerFaces: z.array(z.int().min(0).max(5)).max(6),
});
export const breakSchema = z.object({
  objectId: id, breakFrame: frame, kind: z.enum(['snap', 'cut']),
  material: z.enum(['clay', 'wood', 'metal', 'salt', 'cloth']),
  debris: z.array(boxSchema.extend({ pose: poseSchema })).default([]),
});

/** Each sample holds world position in metres followed by a unit quaternion
 * [qx, qy, qz, qw], from breakFrame through frameCount - 1. Debris has only a spawn pose.
 * Impact frames are absolute ticks on the same fixed clock as the breaks.
 */
export const collapseTrackSchema = z.object({
  version: z.literal(1), fps: z.literal(60), frameCount: z.int().positive(),
  breaks: z.array(breakSchema.extend({
    // Sample zero is the release pose on breakFrame. The final sample is held.
    pieces: z.array(boxSchema.extend({ frames: z.array(poseSchema).min(1) })).min(1),
  })),
  impacts: z.array(z.object({
    frame, objectId: id, material: breakSchema.shape.material, speed: z.number().nonnegative(), at: vec3,
  })),
}).superRefine((track, ctx) => {
  const ids = new Set<string>();
  const pieces = new Map<string, typeof track.breaks[number]>();
  function addId(value: string) {
    if (ids.has(value)) ctx.addIssue({ code: 'custom', message: 'Duplicate collapse id: ' + value });
    ids.add(value);
  }
  for (const group of track.breaks) {
    addId(group.objectId);
    if (group.breakFrame >= track.frameCount) ctx.addIssue({ code: 'custom', message: 'Break outside track' });
    for (const piece of group.pieces) {
      addId(piece.id);
      pieces.set(piece.id, group);
      if (piece.frames.length !== track.frameCount - group.breakFrame) {
        ctx.addIssue({ code: 'custom', message: 'Wrong sample count for ' + piece.id });
      }
    }
    for (const chip of group.debris) addId(chip.id);
  }
  // Recorded pieces per diorama: [budgets](../../docs/bar.md#budgets).
  if (pieces.size > 400) ctx.addIssue({ code: 'custom', message: 'Exceeds 400 recorded pieces' });
  for (const hit of track.impacts) {
    const group = pieces.get(hit.objectId);
    if (!group || hit.frame < group.breakFrame || hit.frame >= track.frameCount || hit.material !== group.material) {
      ctx.addIssue({ code: 'custom', message: 'Invalid recorded impact for ' + hit.objectId });
    }
  }
});

export type CollapseTrack = z.infer<typeof collapseTrackSchema>;
export type RecordedBreak = CollapseTrack['breaks'][number];
export type BoxSpec = z.infer<typeof boxSchema>;
export type Pose = z.infer<typeof poseSchema>;
