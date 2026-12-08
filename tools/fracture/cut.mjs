// The Sculta WASM session resolves load() against its in-memory asset table.
import { readFile, writeFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { loadSculta } from 'sculta-3d';

const [skin, recipe, output] = process.argv.slice(2);
const engine = await loadSculta();
const session = engine.createSession();
try {
  session.insertAsset(basename(skin), await readFile(skin));
  const result = session.eval(await readFile(recipe, 'utf8'), { strict: true });
  if (!result.ok) throw new Error(result.text);
  await writeFile(output, session.exportSceneBytes('glb'));
} finally {
  session.free();
}
