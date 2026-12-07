import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import { Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const root = new URL('../../', import.meta.url);
const file = path => readFile(new URL(path, root));
const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
const figures = ['harvester', 'pump-keeper', 'neighbour'];
const caseOne = [
  'pump-house', 'tool-shed', 'drying-shed', 'brine-cistern', 'settling-vat',
  'boardwalk', 'salt-heap', 'salt-windrow', 'scraper-rake', 'tined-rake', 'fence',
  ...figures,
];

test('the manifest describes the shipped, ground-aligned meshes that Three.js draws', async () => {
  const { models, totals } = JSON.parse(await file('public/assets/manifest.json'));
  const sources = (await readdir(new URL('assets/sculta/', root)))
    .filter(name => name.endsWith('.sculta')).map(name => name.slice(0, -7)).sort();
  assert.deepEqual(models.map(model => model.name), sources);
  for (const name of caseOne) assert.ok(sources.includes(name), name);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let triangles = 0;
  let bytes = 0;
  let caseTriangles = 0;
  for (const model of models) {
    const glb = await file(`public/assets/models/${model.name}.glb`);
    assert.equal(model.sourceSha256, sha256(await file(`assets/sculta/${model.name}.sculta`)));
    assert.equal(model.glbSha256, sha256(glb));
    assert.equal(model.bytes, glb.byteLength);
    const { scene, parser } = await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '');
    assert.ok(parser.json.extensionsRequired.includes('EXT_meshopt_compression'), model.name);

    let drawn = 0;
    scene.traverse(part => {
      if (part.isMesh) drawn += (part.geometry.index ?? part.geometry.attributes.position).count / 3;
    });
    assert.ok(drawn > 0 && Number.isInteger(drawn), model.name);
    assert.equal(model.triangles, drawn, model.name);
    const bounds = new Box3().setFromObject(scene, true);
    assert.ok(Math.abs(bounds.min.y) < 0.001, `${model.name} base at ${bounds.min.y} m`);
    if (figures.includes(model.name)) {
      assert.ok(bounds.max.y > 1.4 && bounds.max.y < 2.1, `${model.name} height ${bounds.max.y} m`);
      for (const part of ['body', 'head', 'armL', 'armR']) assert.ok(scene.getObjectByName(part), part);
    }
    if (model.name === 'pump-house') {
      for (const part of ['wallWest', 'wallEast', 'roof', 'mainBeam', 'boltPlate', 'pipe', 'wheel']) {
        const node = scene.getObjectByName(part);
        assert.ok(node?.getObjectByProperty('isMesh', true), part);
      }
    }
    bytes += glb.byteLength;
    triangles += drawn;
    if (caseOne.includes(model.name)) caseTriangles += drawn;
  }
  assert.deepEqual(totals, { triangles, bytes });
  const bar = (await file('docs/bar.md')).toString();
  const budget = Number(bar.match(/Triangles for each diorama, pieces included \| ≤ ([\d,]+)/)[1].replaceAll(',', ''));
  // Leave at least another intact set's worth of geometry for broken surfaces.
  assert.ok(caseTriangles * 2 <= budget, `${caseTriangles} intact triangles of ${budget}`);
});
