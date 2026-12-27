// Films the trailer's takes frame by frame on the game clock, and joins them with ffmpeg.
//   node tools/capture/film.mjs [takes...] [--fps 30] [--tier webgl2]
// --fps 12 --tier webgl2 makes a quick draft to check the framing.
// Each take becomes captures/film/<take>.mp4. Without names, all of them become trailer.mp4 too.
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { openStudio, size, tiers } from './game.mjs';
import { cases, openBoard, openCase, openHub, output, pool, settle } from './screens.mjs';
import { schedule, takes } from './takes.mjs';

const { values: { fps: rate, tier }, positionals } = parseArgs({
  allowPositionals: true, options: { fps: { type: 'string', default: '60' }, tier: { type: 'string' } },
});
const fps = Number(rate);
if (tier && !tiers.includes(tier)) throw new Error(`--tier takes ${tiers.join(', ')}`);
const unknown = positionals.filter(name => !takes.some(take => take.name === name));
if (unknown.length) throw new Error(`Unknown: ${unknown.join(', ')}. Choose from: ${takes.map(take => take.name).join(', ')}`);
const chosen = positionals.length ? takes.filter(take => positionals.includes(take.name)) : takes;
const reels = new Map(chosen.map(take => [take, schedule(take, fps)]));
execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); // Fail now, not after the first take.
const folder = output + 'film/';
await mkdir(folder, { recursive: true });

function ffmpeg(args) {
  const child = spawn('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: ['pipe', 'inherit', 'inherit'] });
  // A failed encoder closes the pipe. Its exit code, not the broken pipe, is the error to show.
  child.stdin.on('error', () => {});
  const finished = new Promise((resolve, reject) => {
    child.on('error', reject);
    child.on('close', code => code ? reject(new Error(`ffmpeg failed with code ${code}`)) : resolve());
  });
  finished.catch(() => {});
  return { child, finished };
}

function encoder(file) {
  return ffmpeg([
    '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-i', '-',
    // The page is full-range sRGB. Convert it with the matrix that HD players assume, and say so.
    '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '16', '-movflags', '+faststart', file,
  ]);
}

const lead = 60; // The camera eases to its place. Give it a second before the first frame.

/** The game at a take's first frame. */
async function open(studio, { scene, caseId, tick, speaker, solved = 0, from = {} }) {
  const data = cases.find(({ id }) => id === caseId);
  const game = scene === 'title' ? await studio.open()
    : scene === 'hub' ? await openHub(studio, cases.slice(0, solved).map(({ id }) => id))
      : await openCase(studio, data);
  if (scene === 'storm') await game.step(tick - lead);
  else if (data) await settle(game);
  await game.stage('turn', { yaw: 0, pitch: 0, zoom: 1, ...from });
  await game.step(lead);
  if (scene === 'dialogue') await game.press(`[data-action=talk-${speaker}]`);
  if (scene === 'board') await openBoard(game, data, []);
  return game;
}

async function film(studio, take) {
  const started = performance.now();
  const game = await open(studio, take);
  // An interrupted take keeps this name, so it never passes for a finished one.
  const partial = folder + take.name + '.partial.mp4';
  const { child, finished } = encoder(partial);
  try {
    await game.hud(!!take.hud);
    const frames = reels.get(take);
    for (const [i, { cues, ...move }] of frames.entries()) {
      for (const cue of cues) {
        if ('press' in cue) await game.press(cue.press);
        if ('glow' in cue) await game.stage('glow', cue.glow);
      }
      await game.stage('film', move);
      if (!child.stdin.write(await game.picture())) await Promise.race([once(child.stdin, 'drain'), finished]);
      if ((i + 1) % (fps * 2) === 0) console.log(`${take.name}: ${i + 1} of ${frames.length} frames`);
    }
    child.stdin.end();
    await finished;
    await rename(partial, folder + take.name + '.mp4');
    console.log(`${take.name}.mp4: ${frames.length / fps} s, filmed in ${Math.round((performance.now() - started) / 1000)} s`);
  } finally {
    child.stdin.destroy();
    await game.close();
  }
}

const studio = await openStudio(tier);
try {
  await pool(chosen, take => film(studio, take));
} finally {
  await studio.close();
}
if (!positionals.length) {
  // Every take has the same encoding, so the cut joins them without a second compression.
  await writeFile(folder + 'trailer.txt', takes.map(take => `file '${take.name}.mp4'\n`).join(''));
  const { child, finished } = ffmpeg(['-f', 'concat', '-safe', '0', '-i', folder + 'trailer.txt', '-c', 'copy',
    '-movflags', '+faststart', folder + 'trailer.mp4']);
  child.stdin.end();
  await finished;
  console.log('trailer.mp4');
}
await writeFile(folder + 'about.json', JSON.stringify({ ...studio.about, size, fps, takes: chosen.map(({ name }) => name) }, null, 2) + '\n');
