import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

const [input, output, diagnostic] = process.argv.slice(2);
if (!input || !output) throw new Error('Usage: node tools/fracture/record.mjs SCENE.json TRACK.json [TRACE.json]');
const { module: { record } } = await runnerImport(fileURLToPath(new URL('./record.ts', import.meta.url)));
const trace = diagnostic && { strikes: [], impacts: [], peakSpin: { value: 0, frame: 0, subject: '' } };
const track = await record(JSON.parse(await readFile(input, 'utf8')), trace || undefined);
if (diagnostic) await writeFile(diagnostic, JSON.stringify(trace) + '\n');
await writeFile(output, JSON.stringify(track) + '\n');
