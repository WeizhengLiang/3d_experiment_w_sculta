import { expect, it } from 'vitest';
import { requestedTier, resolveTier } from '../../../src/core/tier';

it('gives a valid URL override priority over the saved preference', () => {
  expect(requestedTier('?tier=webgl2', 'webgpu-high')).toBe('webgl2');
  expect(requestedTier('?tier=other', 'webgpu-low')).toBe('webgpu-low');
  expect(requestedTier('', null)).toBeNull();
});

it('uses the initialized backend, then the quality override or device hint', () => {
  expect(resolveTier('webgpu-high', false, false)).toBe('webgl2');
  expect(resolveTier(null, true, false)).toBe('webgpu-high');
  expect(resolveTier(null, true, true)).toBe('webgpu-low');
  expect(resolveTier('webgpu-low', true, false)).toBe('webgpu-low');
  expect(resolveTier('webgpu-high', true, true)).toBe('webgpu-high');
});
