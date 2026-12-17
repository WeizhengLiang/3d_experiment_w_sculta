import { readFileSync } from 'node:fs';
import { NodeIO } from '@gltf-transform/core';
import { expect, it } from 'vitest';
import puzzle from '../../../content/cases/case2.json';
import diorama from '../../../content/dioramas/caravan-stop.json';
import strings from '../../../content/strings/en.json';

const text: Record<string, string> = strings;

// Clue pieces are real shards picked from the pieces GLB by id (#62); no staged stand-ins.
it.each([
  { id: 'cart-wheel-west', library: 'caravan-cart' },
  { id: 'cart-bed-sand', library: 'storm-sand' },
  { id: 'stall-canopy-sand', library: 'storm-sand' },
])('$id is a named clickable piece of the shipped $library GLB', async ({ id, library }) => {
  const model = diorama.models.find(m => m.breakable?.piecesUrl === `./assets/pieces/${library}.glb`);
  const nameId = (model?.breakable as { clickablePieces?: Record<string, string> } | undefined)?.clickablePieces?.[id];
  expect(nameId, id).toBeDefined();
  expect(text[nameId!], nameId).toBeTruthy();
  const { json } = await new NodeIO().binaryToJSON(readFileSync(`public/assets/pieces/${library}.glb`));
  expect(json.nodes?.some(node => node.name === id && node.mesh !== undefined), id).toBe(true);
  expect(diorama.models.some(m => m.id === id), `${id} has no staged stand-in model`).toBe(false);
});

it('gives every clue object and every villager a spoken name', () => {
  const pieces = new Set(diorama.models.flatMap(m =>
    Object.keys((m.breakable as { clickablePieces?: Record<string, string> } | undefined)?.clickablePieces ?? {})));
  for (const id of [...puzzle.clues.map(clue => clue.objectId), ...puzzle.characters.map(c => c.id)]) {
    const model = diorama.models.find(m => m.id === id) as { clickable?: boolean; nameId?: string } | undefined;
    expect(pieces.has(id) || (model?.clickable === true && !!text[model.nameId ?? '']), id).toBe(true);
  }
});
