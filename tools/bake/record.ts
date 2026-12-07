import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { EventBus } from '../../src/core/events.ts';
import type { GameContext, Services, WindField } from '../../src/core/system.ts';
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

type BakeWind = Pick<StormWind, 'reset' | 'advance' | 'sample'>;

function canDrive(field: WindField): field is WindField & BakeWind {
  return 'reset' in field && typeof field.reset === 'function'
    && 'advance' in field && typeof field.advance === 'function' && typeof field.sample === 'function';
}

async function sceneWind(): Promise<BakeWind> {
  const systemPath = fileURLToPath(new URL('../../src/world/system.ts', import.meta.url));
  // Only the known foundation stub may use the standalone gusts. Any change
  // to the live provider must participate in the bake or produce an error.
  const source = (await readFile(systemPath, 'utf8')).replaceAll('\r\n', '\n');
  if (createHash('sha256').update(source).digest('hex') === 'a71b205b91926cef828d35790d5b2d6dcea6abf99b32b7c044eea27dda701f84') {
    const { StormWind } = await import('./standalone-wind.ts');
    return new StormWind();
  }
  const { runnerImport } = await import('vite');
  type WorldModule = { default: { init(ctx: Pick<GameContext, 'events' | 'services'>): void | Promise<void> } };
  const { module } = await runnerImport<WorldModule>(systemPath);
  const registryPath = fileURLToPath(new URL('../../src/core/system.ts', import.meta.url));
  const { module: core } = await runnerImport<typeof import('../../src/core/system.ts')>(registryPath);
  const services = new core.ServiceRegistry<Services>();
  await module.default.init({ events: new EventBus(), services });
  const field = services.get('wind');
  if (!canDrive(field)) throw new Error('Bake needs the live wind field to implement reset(direction, seed), advance(time, intensity, stepS) and sample(position)');
  return field;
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
