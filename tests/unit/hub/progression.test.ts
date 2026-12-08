import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { Group } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import manifest from '../../../content/dioramas/hub.json';
import strings from '../../../content/strings/en.json';
import { hubCases, loadHub } from '../../../src/case/hub';
import { freshSave } from '../../../src/core/save';
import { dioramaSchema } from '../../../src/scene/manifest';

const pump = 'pump-house', caravan = 'caravan-stop', beacon = 'beacon-tower';

describe('the family salt works', () => {
  it.each([
    [[], ['open', 'locked', 'locked']],
    [[pump], ['solved', 'open', 'locked']],
    [[pump, caravan], ['solved', 'solved', 'open']],
    [[beacon, pump, caravan], ['solved', 'solved', 'solved']],
    [['unknown-case', pump, pump], ['solved', 'open', 'locked']],
  ])('reads the marker states from solved case IDs %j', (casesSolved, states) => {
    const markers = hubCases({ ...freshSave(), casesSolved });
    expect(markers.map(marker => marker.caseId)).toEqual([pump, caravan, beacon]);
    expect(markers.map(marker => marker.state)).toEqual(states);
  });

  it('places three clickable route stones and ships every referenced model and label', () => {
    const scene = dioramaSchema.parse(manifest);
    const markers = hubCases(freshSave());
    expect(scene.light).toBe('calm');
    expect(scene.models.filter(m => m.clickable).map(m => m.id).sort())
      .toEqual(markers.map(marker => marker.modelId).sort());
    for (const model of scene.models) {
      expect(existsSync(resolve('public', model.url)), model.url).toBe(true);
    }
    for (const marker of markers) {
      expect(strings).toHaveProperty([marker.titleId]);
      expect(strings).toHaveProperty([marker.changeTextId]);
    }
  });

  it('reveals the authored changes on the loaded diorama and keeps earlier changes', async () => {
    const scene = dioramaSchema.parse(manifest);
    const models = new Map(scene.models.map(model => [model.id, new Group()]));
    const diorama = {
      async load(id: string) { expect(id).toBe('hub'); return scene; },
      current: () => scene,
      object: (id: string) => models.get(id),
    };
    const visible = () => [...models].filter(([, model]) => model.visible).map(([id]) => id);
    await loadHub(diorama, freshSave());
    expect(visible()).toContain('family-house');
    const original = visible();
    let previous = original;
    for (const [index, caseId] of [pump, caravan, beacon].entries()) {
      await loadHub(diorama, { casesSolved: [pump, caravan, beacon].slice(0, index + 1) });
      expect(visible()).toEqual(expect.arrayContaining(previous));
      const revealed = visible().filter(id => !previous.includes(id));
      expect(revealed.length, caseId).toBeGreaterThan(0);
      expect(revealed.sort()).toEqual([...manifest.caseMarkers[index].reveals].sort());
      previous = visible();
    }
    await loadHub(diorama, freshSave());
    expect(visible()).toEqual(original);
  });
});
