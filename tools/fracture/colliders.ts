import rapier from '@dimforge/rapier3d-deterministic-compat';

// Cook in centimetres so the small wedges on the bolt are well above the
// convex hull builder's numerical tolerance. Track poses and impacts use metres.
export const cm = 100;

export function colliders(piece: { id: string; hulls: number[][] }) {
  return piece.hulls.map((points, index) => {
    const center = [0, 0, 0], count = points.length / 3;
    for (let i = 0; i < points.length; i++) center[i % 3] += points[i] / count;
    const local = Float32Array.from(points, (v, i) => (v - center[i % 3]) * cm);
    const desc = rapier.ColliderDesc.convexHull(local);
    if (!desc) throw new Error('Invalid hull ' + index + ' in ' + piece.id);
    return desc.setTranslation(center[0] * cm, center[1] * cm, center[2] * cm);
  });
}
