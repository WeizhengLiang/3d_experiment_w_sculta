import { expect, it, vi } from 'vitest';
import { EventBus } from '../../../src/core/events';

it('delivers typed payloads to subscribers and named events to observers', () => {
  const bus = new EventBus();
  const found = vi.fn();
  const undo = bus.on('clue:found', found);
  const all = vi.fn();
  const unsubscribe = bus.onAny(all);
  bus.emit({ type: 'case:start', payload: { caseId: 'pan' } });
  const payload = { caseId: 'pan', clueId: 'handle' };
  bus.emit({ type: 'clue:found', payload });
  undo();
  unsubscribe();
  bus.emit({ type: 'clue:found', payload });
  expect(found.mock.calls).toEqual([[payload]]);
  expect(all.mock.calls).toEqual([
    [{ type: 'case:start', payload: { caseId: 'pan' } }],
    [{ type: 'clue:found', payload }],
  ]);
});
