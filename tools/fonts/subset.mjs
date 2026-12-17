// Upstream OFL font from Google Fonts, Ma Shan Zheng v18:
// https://fonts.gstatic.com/s/mashanzheng/v18/NaPecZTRCLxvwo41b4gvzkXaRMTsDIRSfr0.ttf
import { readFile, rename, writeFile } from 'node:fs/promises';
import { brotliDecompressSync } from 'node:zlib';
import subsetFont from 'subset-font';

const relative = path => new URL(path, import.meta.url);
const readStrings = async path => JSON.parse(await readFile(relative(path), 'utf8'));
const ui = await readStrings('../../src/ui/strings.zh-Hans.json');
const content = await readStrings('../../content/strings/zh-Hans.json');
// These labels render in h1, h2 or legend. Dialogue headings use witness names.
// Clue titles (h3), paragraphs, buttons and the HUD use the system body face.
const headings = ['title', 'hub', 'loading', 'credits', 'settings', 'paused', 'notebook',
  'board', 'result', 'dialogue', 'witness', 'clues', 'statements', 'links', 'cause', 'sound', 'display', 'keys'];
const names = Object.entries(content).filter(([key]) => key.endsWith('.name')).map(([, name]) => name);
const chars = new Set([...headings.map(key => ui[key]), ...names].join(''));
const font = brotliDecompressSync(await readFile(relative('./MaShanZheng-Regular.ttf.br')));
const subset = await subsetFont(font, [...chars].sort().join(''), { targetFormat: 'woff2', preserveNameIds: [0, 13, 14] });
if (subset.length > 500_000) throw new Error('Chinese heading font exceeds 500 KB');
const output = relative('../../public/fonts/ma-shan-zheng-zh-Hans.woff2');
const previous = await readFile(output).catch(error => {
  if (error.code !== 'ENOENT') throw error;
});
if (!previous?.equals(subset)) {
  const temporary = new URL(output.href + '.' + process.pid);
  await writeFile(temporary, subset);
  await rename(temporary, output);
}
console.log(`Ma Shan Zheng: ${chars.size} requested characters, ${subset.length} bytes (woff2)`);
