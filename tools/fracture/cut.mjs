// The Sculta WASM session resolves load() against its in-memory asset table.
import { readFile, writeFile } from 'node:fs/promises';
import { loadSculta } from 'sculta-3d';

const [skin, recipe, output] = process.argv.slice(2);
const engine = await loadSculta();
const session = engine.createSession();
try {
  session.insertAsset('roofSkin.obj', await readFile(skin));
  const result = session.eval(await readFile(recipe, 'utf8'), { strict: true });
  if (!result.ok) throw new Error(result.text);
  await writeFile(output, session.exportSceneBytes('glb'));
} finally {
  session.free();
}
