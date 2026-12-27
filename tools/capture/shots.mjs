// Screenshots of each screen at 1920x1080, with the interface (-hud) and without it (-clean).
//   node tools/capture/shots.mjs [names...] [--check] [--tier webgl2]
// Names pick screens: `title`, or `pump-house` for that whole case. Without names, all of them.
// Each image is compared with the last run's. --check fails on a difference and writes nothing.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { openStudio, size, tiers } from './game.mjs';
import { output, pool, select, walks } from './screens.mjs';

const { values: { check, tier }, positionals } = parseArgs({
  allowPositionals: true, options: { check: { type: 'boolean', default: false }, tier: { type: 'string' } },
});
if (tier && !tiers.includes(tier)) throw new Error(`--tier takes ${tiers.join(', ')}`);
const wanted = new Set(select(positionals));
const folder = output + 'shots/';
await mkdir(folder, { recursive: true });

const results = {};
const studio = await openStudio(tier);
try {
  async function shoot(game, name) {
    if (!wanted.has(name)) return;
    for (const hud of [true, false]) {
      await game.hud(hud);
      await game.stage('draw');
      const file = `${name}-${hud ? 'hud' : 'clean'}.png`;
      const image = await game.picture();
      const last = await readFile(folder + file).catch(() => undefined);
      results[file] = last ? last.equals(image) ? 'same' : 'changed' : 'new';
      if (!check) await writeFile(folder + file, image);
      console.log(`${results[file].padEnd(8)}${file}`);
    }
    await game.hud(true);
  }
  await pool(walks.filter(walk => walk.shots.some(name => wanted.has(name))), async walk => {
    const game = await walk.run(studio, shoot);
    await game.close();
  });
} finally {
  await studio.close();
}

const count = result => Object.values(results).filter(value => value === result).length;
console.log(`${Object.keys(results).length} images, ${studio.about.tier} on ${studio.about.graphics.webgpu || studio.about.graphics.webgl2}: ` +
  `${count('same')} same as the last run, ${count('changed')} changed, ${count('new')} new`);
if (!check) await writeFile(folder + 'about.json', JSON.stringify({ ...studio.about, size, files: Object.keys(results).sort() }, null, 2) + '\n');
else if (count('same') < Object.keys(results).length) process.exitCode = 1;
