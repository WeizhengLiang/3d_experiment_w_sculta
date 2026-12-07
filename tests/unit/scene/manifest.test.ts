import { expect, expectTypeOf, it } from 'vitest';
import type { Diorama } from '../../../src/core/system';
import { dioramaSchema } from '../../../src/scene/manifest';
import fixture from './fixtures/three-boxes.json';

it('parses the contracted manifest, including an optional breakable', () => {
  const data = structuredClone(fixture);
  const model = { ...data.models[0], breakable: { piecesUrl: './pieces.glb', kind: 'snap' } };
  const manifest = { ...data, models: [model] };
  const result = dioramaSchema.parse(manifest);
  expect(result).toEqual(manifest);
  expectTypeOf(result).toMatchTypeOf<Diorama>();
});

it.each([
  { sizeM: [0, 4] }, { sizeM: [4] },
  { models: [fixture.models[0], fixture.models[0]] },
  { models: [{ ...fixture.models[0], material: 'paper' }] },
  { models: [{ ...fixture.models[0], at: [1, 2] }] },
  { models: [{ ...fixture.models[0], clickable: 'true' }] },
  { models: [{ ...fixture.models[0], breakable: { kind: 'cut' } }] },
  { light: 'noon' },
  { camera: { ...fixture.camera, zoom: [16, 6] } },
  { camera: { ...fixture.camera, distance: 17 } },
  { camera: { ...fixture.camera, orbitLimitDeg: -5 } },
])('rejects invalid data %j', invalid => {
  expect(dioramaSchema.safeParse({ ...fixture, ...invalid }).success).toBe(false);
});
