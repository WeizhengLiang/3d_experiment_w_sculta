import { expect, it } from 'vitest';
import { Vector2 } from 'three/webgpu';
import { clayImpressions, saltPlates, saltRelief, saltTileM } from '../../../src/render/surface-patterns';

it('keeps individual impressions within 5 cm, with varied orientations, widths and pressures', () => {
  const marks = clayImpressions();
  for (const kind of ['thumb', 'tool'] as const) {
    const group = marks.filter(mark => mark.kind === kind);
    expect(group.length).toBeGreaterThan(1);
    const diameters = group.map(mark => 2 * Math.max(mark.rx, mark.ry));
    expect(Math.max(...diameters)).toBeLessThanOrEqual(0.05);
    expect(Math.max(...diameters) / Math.min(...diameters)).toBeGreaterThan(1.5);
    expect(new Set(group.map(mark => Math.floor(mark.angle / (Math.PI / 4)))).size).toBeGreaterThan(3);
    expect(Math.max(...group.map(mark => mark.pressure)) / Math.min(...group.map(mark => mark.pressure))).toBeGreaterThan(2);
  }
});

it('covers a periodic tile with 5–7 sided plates spanning a 2:1 range in equivalent diameter', () => {
  const plates = saltPlates();
  expect(new Set(plates.map(plate => plate.length))).toEqual(new Set([5, 6, 7]));
  const areas = plates.map(plate => plate.reduce((area, a, i) => {
    const b = plate[(i + 1) % plate.length];
    return area + (a.x * b.y - b.x * a.y) / 2;
  }, 0));
  expect(areas.reduce((sum, a) => sum + a, 0)).toBeCloseTo(1, 8);
  expect(Math.sqrt(Math.max(...areas) / Math.min(...areas))).toBeGreaterThanOrEqual(2);
});

it('bakes a raised crest with opposing lighting normals on the flanks of each plate', () => {
  const { data, width } = saltRelief().image;
  if (!(data instanceof Uint8Array)) throw new Error('Expected a byte relief map');
  const texel = (v: number) => Math.floor((v - Math.floor(v)) * width);
  const sample = (point: Vector2) => {
    const i = 4 * (texel(point.y) * width + texel(point.x));
    return { height: data[i], gradient: new Vector2(data[i + 1] - 128, data[i + 2] - 128) };
  };
  for (const plate of saltPlates()) {
    // Stay clear of junctions, where three crests meet.
    const edges = plate.map((a, i) => ({ a, b: plate[(i + 1) % plate.length] }));
    const { a, b } = edges.sort((u, v) => v.a.distanceToSquared(v.b) - u.a.distanceToSquared(u.b))[0];
    const centre = a.clone().lerp(b, 0.5);
    const normal = new Vector2(a.y - b.y, b.x - a.x).normalize();
    const left = sample(centre.clone().addScaledVector(normal, -0.015 / saltTileM));
    const right = sample(centre.clone().addScaledVector(normal, 0.015 / saltTileM));
    expect(sample(centre).height).toBeGreaterThan(Math.max(left.height, right.height) + 50);
    expect(left.gradient.dot(normal)).toBeGreaterThan(0);
    expect(right.gradient.dot(normal)).toBeLessThan(0);
  }
});
