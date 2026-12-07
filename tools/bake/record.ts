import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { z } from 'zod';
import { boxSchema, breakSchema, collapseTrackSchema, poseSchema, type CollapseTrack } from '../../src/physics/track.ts';
import { BoxWorld, loadRapier } from '../../src/physics/world.ts';
import type { StormWind } from './standalone-wind.ts';

const sceneSchema = z.object({
  frameCount: z.int().positive(),
  wind: z.object({
    seed: z.string(), direction: z.tuple([z.number(), z.number(), z.number()]),
    intensity: z.number().nonnegative(), startFrame: z.int().nonnegative(), endFrame: z.int().nonnegative(),
  }),
  breaks: z.array(breakSchema.extend({
    pieces: z.array(boxSchema.extend({ pose: poseSchema })).min(1),
  })),
});

async function sceneWind(): Promise<StormWind> {
  // Use the Storm stream's implementation when present. The standalone copy
  // also allows baking on the foundation checkout, before issue 6 is integrated.
  const source = new URL('../../src/world/wind.ts', import.meta.url);
  const module = existsSync(source) ? await import(source.href) : await import('./standalone-wind.ts');
  return new module.StormWind();
}

export async function record(input: unknown): Promise<CollapseTrack> {
  const scene = sceneSchema.parse(input);
  const breaks = scene.breaks.map(group => ({
    ...group, pieces: group.pieces.map(({ pose, ...box }) => ({ ...box, frames: [pose] })),
  }));
  const track: CollapseTrack = { version: 1, fps: 60, frameCount: scene.frameCount, breaks, impacts: [] };
  const wind = await sceneWind();
  wind.reset(scene.wind.direction, scene.wind.seed);
  const world = new BoxWorld(await loadRapier());
  try {
    for (const group of breaks) {
      for (const piece of group.pieces) world.addRecorded(piece, piece.frames[0], group.material);
    }
    for (let frame = 0; frame < track.frameCount; frame++) {
      if (frame > 0) {
        const previous = frame - 1;
        const active = previous >= scene.wind.startFrame && previous < scene.wind.endFrame;
        wind.advance(previous / track.fps, active ? scene.wind.intensity : 0, 1 / track.fps);
        world.step(wind, hit => track.impacts.push({ frame, ...hit }));
      }
      for (const group of breaks) {
        if (frame < group.breakFrame) continue;
        for (const piece of group.pieces) {
          if (frame === group.breakFrame) {
            world.release(piece.id);
            piece.frames[0] = world.pose(piece.id)!;
          } else {
            piece.frames.push(world.pose(piece.id)!);
          }
        }
      }
    }
    return collapseTrackSchema.parse(track);
  } finally {
    world.dispose();
  }
}

if (import.meta.main) {
  const [source, destination] = process.argv.slice(2);
  if (!source || !destination) throw new Error('Usage: node tools/bake/record.ts SCENE.json TRACK.json');
  const track = await record(JSON.parse(await readFile(source, 'utf8')));
  await mkdir(dirname(destination), { recursive: true });
  await writeFile(destination, JSON.stringify(track) + '\n');
}
