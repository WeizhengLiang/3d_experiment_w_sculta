import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node tools/fracture/record.mjs SCENE.json TRACK.json');
const { module: { record } } = await runnerImport(fileURLToPath(new URL('./record.ts', import.meta.url)));
const track = await record(JSON.parse(await readFile(input, 'utf8')));
await writeFile(output, JSON.stringify(track) + '\n');
