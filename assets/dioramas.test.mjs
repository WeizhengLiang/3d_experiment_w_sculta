import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { Box3 } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { figureSchema } from '../src/case/schema.ts';

const assets = new URL('../public/assets/', import.meta.url);
const { models } = JSON.parse(await readFile(new URL('manifest.json', assets)));
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
async function load(name) {
  const bytes = await readFile(new URL(`models/${name}.glb`, assets));
  return (await loader.parseAsync(Uint8Array.from(bytes).buffer, '')).scene;
}

const placements = {
  'Family salt works': {
    'family-house': 1, 'drying-rack': 2, 'salt-heaps': 2, 'works-cart': 1,
    'notice-board': 1, 'pump-marker': 1, 'caravan-marker': 1, 'beacon-marker': 1,
    harvester: 1, neighbour: 1,
  },
  'Caravan stop': {
    'caravan-cart': 1, 'market-stall': 1, 'salt-sack': 6, 'water-trough': 1,
    'rest-stop-shelter': 1, trader: 1, harvester: 1, neighbour: 1,
  },
  'Beacon tower': {
    'beacon-tower': 1, 'guide-rope-line': 2, 'keeper-hut': 1,
    'beacon-keeper': 1, harvester: 1, trader: 1,
  },
};

const bar = await readFile(new URL('../docs/bar.md', import.meta.url), 'utf8');
const cap = Number(bar.match(/Triangles for each diorama, pieces included \| ≤ ([\d,]+)/)[1].replaceAll(',', ''));
for (const [scene, quantities] of Object.entries(placements)) {
  test(`${scene} fits with a full extra set of triangles for fracture`, t => {
    let intact = 0;
    for (const [name, quantity] of Object.entries(quantities)) {
      const model = models.find(entry => entry.name === name);
      assert.ok(model, `missing ${name} in manifest`);
      intact += model.triangles * quantity;
    }
    t.diagnostic(`${intact} intact + ${intact} fracture allowance = ${intact * 2} of ${cap}`);
    assert.ok(intact * 2 <= cap);
  });
}

const corners = ['SW', 'SE', 'NW', 'NE'];
const detachable = {
  'caravan-cart': ['wheelL', 'wheelR', 'axle', 'bed', 'tailgate'],
  'market-stall': ['awning', 'counter', 'frontBeam', 'backBeam', 'rafterW', 'rafterE', ...corners.map(c => 'post' + c)],
  'guide-rope-line': ['postWest', 'postMid', 'postEast', 'ropeWest', 'ropeEast'],
  'beacon-tower': [
    ...corners.flatMap(c => ['leg' + c, 'guy' + c, 'stake' + c]),
    ...['South', 'East', 'North', 'West'].flatMap(side => ['brace' + side + 'A', 'brace' + side + 'B']),
    'platform', 'lampHousing',
  ],
  trader: ['body', 'head', 'armL', 'armR'],
  'beacon-keeper': ['body', 'head', 'armL', 'armR'],
};

for (const [name, parts] of Object.entries(detachable)) {
  test(`${name} exposes independently movable mesh parts`, async () => {
    const scene = await load(name);
    const claimed = new Set();
    for (const part of parts) {
      const node = scene.getObjectByName(part);
      assert.ok(node?.getObjectByProperty('isMesh', true), `${name}/${part}`);
      node.traverse(child => {
        if (!child.isMesh) return;
        assert.ok(!claimed.has(child), `${part} includes another detachable part`);
        claimed.add(child);
      });
    }
    if (name === 'trader' || name === 'beacon-keeper') {
      const villagers = JSON.parse(await readFile(new URL('villagers.json', import.meta.url)));
      assert.equal(figureSchema.parse(villagers[name]).modelUrl, `./assets/models/${name}.glb`);
      const height = new Box3().setFromObject(scene, true).max.y;
      assert.ok(height > 1.4 && height < 2.1, `figure height ${height} m`);
    }
    if (name === 'beacon-tower') {
      const cutRope = scene.getObjectByName('guySW');
      const tail = cutRope.getObjectByName('stakeTail');
      const length = cutRope.getObjectByName('towerLength');
      assert.ok(tail?.isMesh && length?.isMesh, 'two separately removable lengths at the cut');
      for (const c of corners) {
        const bounds = part => new Box3().setFromObject(scene.getObjectByName(part + c), true);
        assert.ok(bounds('guy').intersectsBox(bounds('stake')), `guy${c} reaches its stake`);
        assert.ok(bounds('guy').intersectsBox(bounds('leg')), `guy${c} reaches its leg`);
      }
    }
  });
}
