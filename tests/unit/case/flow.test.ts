import { expect, it, vi } from 'vitest';
import { game } from './game';

it('settles the scene and audio when the storm is skipped before the collapse', async () => {
  const { ctx, runtime, data } = game();
  const skip = vi.spyOn(ctx.services.get('collapse'), 'skip');
  const phases: string[] = [];
  ctx.events.on('storm:phase', ({ phase }) => phases.push(phase));
  const intensity = vi.spyOn(ctx.services.get('audio'), 'setStormIntensity');
  await runtime.start(data.id);
  ctx.clock.step(60);
  ctx.state.goto('investigate');
  expect(skip).toHaveBeenCalledOnce();
  expect(phases).toEqual(['calm', 'build', 'after']);
  expect(intensity).toHaveBeenLastCalledWith(0);
});

it('loads and prepares at intro, plays once at peak, investigates, deduces, then replays at result', async () => {
  const { ctx, runtime, data } = game();
  const calls: string[] = [];
  const states: string[] = [];
  const collapse = ctx.services.get('collapse');
  const diorama = ctx.services.get('diorama');
  const load = diorama.load;
  vi.spyOn(diorama, 'load').mockImplementation(id => {
    calls.push(`load ${id} in ${ctx.state.state}`);
    return load(id);
  });
  vi.spyOn(collapse, 'prepare').mockImplementation(async id => { calls.push(`prepare ${id} in ${ctx.state.state}`); });
  let finishCollapse = () => {};
  vi.spyOn(collapse, 'play').mockImplementation(() => {
    calls.push(`play in ${ctx.state.state}`);
    return new Promise<void>(resolve => { finishCollapse = resolve; });
  });
  const look = ctx.services.get('look');
  vi.spyOn(look, 'setLight').mockImplementation(light => { calls.push(`light ${light}`); });
  vi.spyOn(look, 'setFocus').mockImplementation(target => { calls.push(`focus ${target.join(',')}`); });
  vi.spyOn(ctx.services.get('audio'), 'setStormIntensity').mockImplementation(x => { calls.push(`volume ${x}`); });
  ctx.events.on('state:change', ({ to }) => states.push(to));
  ctx.events.on('storm:phase', ({ phase }) => calls.push(phase));
  await runtime.start(data.id);
  ctx.clock.step(60);
  ctx.state.goto('pause');
  const beforePause = [...calls];
  ctx.clock.step(600);
  expect(calls).toEqual(beforePause);
  ctx.state.goto('storm');
  ctx.clock.step(180);
  expect(ctx.state.state).toBe('storm');
  const investigated = new Promise<void>(resolve => ctx.events.on('state:change', ({ to }) => {
    if (to === 'investigate') resolve();
  }));
  finishCollapse();
  await investigated;
  expect(ctx.state.state).toBe('investigate');
  runtime.findClue('salt');
  runtime.findClue('latch');
  runtime.hear('locked');
  const panel = (panel: 'board' | null) => ctx.events.emit({ type: 'ui:panel', payload: { panel } });
  panel('board');
  panel(null);
  panel('board');
  runtime.submit(data.answer.causeId, data.answer.links);
  finishCollapse();
  await Promise.resolve();
  expect(ctx.save.load().save.currentState).toBe('caseResult');
  ctx.state.goto('hub');
  expect(states).toEqual([
    'caseIntro', 'storm', 'pause', 'storm', 'investigate', 'deduce', 'investigate', 'deduce', 'caseResult', 'hub',
  ]);
  expect(calls).toEqual([
    'load pump-house in caseIntro', 'light calm', 'focus 2,1,3', 'prepare pump-house in caseIntro',
    'calm', 'volume 0', 'build', 'volume 0.5', 'light storm', 'peak', 'volume 1', 'play in storm',
    'settle', 'volume 0.25', 'after', 'volume 0', 'light dusk', 'play in caseResult',
  ]);
  expect(ctx.save.load().save.currentState).toBe('hub');
  expect(runtime.view().caseId).toBe('');
});
