export const qualityTiers = ['webgpu-high', 'webgpu-low', 'webgl2'] as const;
export type QualityTier = typeof qualityTiers[number];
export type Tier = QualityTier;

export function requestedTier(search: string, saved: QualityTier | null): QualityTier | null {
  const query = new URLSearchParams(search).get('tier');
  return qualityTiers.find(tier => tier === query) ?? saved;
}

/** Call after renderer.init() has selected a backend, before drawing frame one. */
export function resolveTier(override: QualityTier | null, isWebGPU: boolean, lowPower: boolean): QualityTier {
  if (!isWebGPU) return 'webgl2';
  return override ?? (lowPower ? 'webgpu-low' : 'webgpu-high');
}
