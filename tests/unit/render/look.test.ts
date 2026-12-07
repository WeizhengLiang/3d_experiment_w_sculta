import { describe, expect, it } from 'vitest';
import { Color, DirectionalLight, HemisphereLight, NodeMaterial } from 'three/webgpu';
import { LookLighting } from '../../../src/render/lighting';
import { makeMaterial } from '../../../src/render/materials';

describe('look materials', () => {
  it.each(['clay', 'wood', 'metal', 'salt', 'cloth'] as const)('builds a tinted %s node material', kind => {
    const material = makeMaterial(kind, { color: '#ba835d' });
    expect(material).toBeInstanceOf(NodeMaterial);
    expect(material.color.getHexString()).toBe('ba835d');
    expect(material.colorNode).toBeTruthy();
  });

  it('darkens fracture faces without changing the outer clay tint', () => {
    const color = '#bb6e4b';
    const outside = makeMaterial('clay', { color });
    const inside = makeMaterial('clay', { color, inner: true });
    expect(inside.color.r).toBeGreaterThan(0);
    expect(inside.color.r).toBeLessThan(outside.color.r);
    expect(outside.color.equals(new Color(color))).toBe(true);
  });
});

it('blends lights on game time and retargets from the visible light', () => {
  const key = new DirectionalLight();
  const fill = new HemisphereLight();
  const rig = new LookLighting(key, fill);
  rig.setLight('storm', 0);
  const storm = key.color.clone();
  rig.setLight('calm', 0);
  const calm = key.color.clone();
  const calmFill = fill.intensity;
  rig.setLight('storm', 2);
  expect(key.color.equals(calm)).toBe(true);
  rig.advance(1);
  expect(key.color.r).toBeCloseTo(calm.clone().lerp(storm, 0.5).r);
  expect(fill.intensity).not.toBe(calmFill);
  const halfway = key.color.clone();
  rig.setLight('dusk', 1);
  rig.advance(0);
  expect(key.color.equals(halfway)).toBe(true);
  rig.advance(2);
  const end = key.color.clone();
  rig.setLight('dusk', 0);
  expect(key.color.getHex()).toBe(end.getHex());
  expect(key.color.equals(halfway)).toBe(false);
});
