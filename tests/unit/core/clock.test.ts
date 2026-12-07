import { expect, it, vi } from 'vitest';
import { Clock } from '../../../src/core/clock';

it('drops whole catch-up steps beyond five and retains the interpolation fraction', () => {
  const tick = vi.fn();
  const clock = new Clock(tick);
  clock.advance(1 / 120);
  expect(clock.advance(5)).toBeCloseTo(0.5);
  expect(tick).toHaveBeenCalledTimes(5);
  expect(clock.advance(1 / 120)).toBeCloseTo(0);
  expect(tick).toHaveBeenCalledTimes(6);
});

it('accumulates wall seconds and returns the fraction left for interpolation', () => {
  const tick = vi.fn();
  const clock = new Clock(tick);
  expect(clock.advance(1 / 120)).toBeCloseTo(0.5);
  expect(tick).not.toHaveBeenCalled();
  expect(clock.advance(1 / 120)).toBeCloseTo(0);
  clock.advance(1 / 30);
  expect(tick.mock.calls).toEqual(Array(3).fill([1 / 60]));
});

it('scales only elapsed wall time and can advance paused time by exact frames', () => {
  const tick = vi.fn();
  const clock = new Clock(tick);
  clock.timeScale = 0.5;
  clock.advance(1 / 30);
  clock.pause();
  clock.advance(3);
  expect(tick).toHaveBeenCalledTimes(1);
  clock.step(120);
  expect(tick).toHaveBeenCalledTimes(121);
  clock.resume();
  clock.advance(1 / 30);
  expect(tick).toHaveBeenCalledTimes(122);
  expect(() => clock.step(0.5)).toThrow();
  expect(() => clock.step(-1)).toThrow();
  expect(() => { clock.timeScale = Infinity; }).toThrow();
});
