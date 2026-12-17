import { z } from 'zod';
import catalog from '../../content/strings/en.json' with { type: 'json' };

// Picking retains this token until focus changes. Resolve it at the live region
// so a language change can update the currently announced item as well.
declare const __CONTENT_STRING_IDS__: readonly string[];
const keys = typeof __CONTENT_STRING_IDS__ === 'undefined' ? Object.keys(catalog) : __CONTENT_STRING_IDS__;
export const objectNames: Readonly<Record<string, string>> = Object.fromEntries(keys.map(id => [id, id]));

const id = z.string().min(1);
const nameId = id.refine(key => Object.hasOwn(objectNames, key), 'Unknown object name in strings catalog');
const vec3 = z.tuple([z.number(), z.number(), z.number()]);
const dimensions = z.tuple([z.number().positive(), z.number().positive()]);
export const materialKind = z.enum(['clay', 'wood', 'metal', 'salt', 'cloth']);
const model = z.object({
  id, url: id, at: vec3, rotDeg: vec3,
  material: materialKind,
  breakable: z.object({
    piecesUrl: id, kind: z.enum(['snap', 'cut']), clickablePieces: z.record(id, nameId).optional(),
  }).optional(),
  nameId: nameId.optional(),
  clickable: z.boolean().optional(),
}).refine(model => !model.clickable || model.nameId !== undefined, {
  path: ['nameId'], message: 'Clickable models require a catalog name',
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

export async function loadManifest(id: string, url: string) {
  try {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = dioramaSchema.safeParse(await response.json());
    if (!result.success) {
      throw new Error(result.error.issues.map(issue => `${issue.path.join('.') || 'manifest'}: ${issue.message}`).join('\n'));
    }
    if (result.data.id !== id) throw new Error(`id: expected ${id}, received ${result.data.id}`);
    return result.data;
  } catch (cause) {
    const detail = cause instanceof Error ? cause.message : String(cause);
    throw new Error(`Could not load diorama ${id} (${url}): ${detail}`, { cause });
  }
}
