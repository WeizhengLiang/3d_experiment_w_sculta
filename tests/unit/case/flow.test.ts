import { expect, it, onTestFinished, vi } from 'vitest';
import { holdAtIntro } from '../../../src/case/flow';
import * as weather from '../../../src/vfx/cases';
import effects from '../../../src/vfx/system';
import world from '../../../src/world/system';
import { game } from './game';

function stormGame() {
  const gameState = game(undefined, effects);
  const { ctx, data } = gameState;
  const lookup = vi.spyOn(weather, 'caseWeather').mockImplementation(id => id === data.id ? data : undefined);
  world.init(ctx);
  effects.init(ctx);
  onTestFinished(() => {
    effects.dispose();
    lookup.mockRestore();
  });
  return gameState;
}

it('holds a ready case at its intro until the player begins the storm', async () => {
  const { ctx, runtime, data } = stormGame();
  onTestFinished(holdAtIntro(ctx));
  const collapse = ctx.services.get('collapse');
  const prepare = vi.spyOn(collapse, 'prepare');
  const play = vi.spyOn(collapse, 'play');
  const phases: string[] = [];
  ctx.events.on('storm:phase', ({ phase }) => phases.push(phase));
  await runtime.start(data.id);
  expect(prepare).toHaveBeenCalledOnce();
  // Longer than the whole storm. Reading takes as long as the player likes.
  ctx.clock.step(600);
  expect(ctx.state.state).toBe('caseIntro');
  expect(ctx.save.load().save.currentState).toBe('caseIntro');
  expect(play).not.toHaveBeenCalled();
  expect(phases).toEqual([]);
  ctx.state.goto('storm');
  expect(play).toHaveBeenCalledOnce();
  ctx.clock.step(60);
  expect(phases).toEqual(['calm', 'build']);
});

it('starts playback on storm entry and skips the running track when leaving early', async () => {
  const { ctx, runtime, data } = stormGame();
  const collapse = ctx.services.get('collapse');
  const play = vi.spyOn(collapse, 'play').mockReturnValue(new Promise<void>(() => {}));
  const skip = vi.spyOn(collapse, 'skip');
  const light = vi.spyOn(ctx.services.get('look'), 'setLight');
  const phases: string[] = [];
  ctx.events.on('storm:phase', ({ phase }) => phases.push(phase));
  const intensity = vi.spyOn(ctx.services.get('audio'), 'setStormIntensity');
  await runtime.start(data.id);
  expect(play).toHaveBeenCalledOnce();
  ctx.clock.step(60);
  ctx.state.goto('investigate');
  expect(play).toHaveBeenCalledOnce();
  expect(play).toHaveBeenCalledBefore(skip);
  expect(skip).toHaveBeenCalledOnce();
  expect(phases).toEqual(['calm', 'build', 'after']);
  expect(intensity).toHaveBeenLastCalledWith(0);
  expect(light).toHaveBeenLastCalledWith('dusk');
});

it.each(['playing', 'finished'])('keeps the same %s track when skipping after peak', async status => {
  const { ctx, runtime, data } = stormGame();
  const collapse = ctx.services.get('collapse');
  let finishTrack = () => {};
  const track = new Promise<void>(resolve => { finishTrack = resolve; });
  const play = vi.spyOn(collapse, 'play').mockReturnValue(track);
  const skip = vi.spyOn(collapse, 'skip').mockImplementation(finishTrack);
  await runtime.start(data.id);
  ctx.clock.step(108);
  expect(play).toHaveBeenCalledOnce();
  if (status === 'finished') {
    finishTrack();
    await track;
  }
  ctx.state.goto('investigate');
  expect(play).toHaveBeenCalledOnce();
  expect(skip).toHaveBeenCalledTimes(status === 'playing' ? 1 : 0);
});

it('can retry preparation from caseIntro using the authored track URL', async () => {
  const { ctx, runtime, data } = game();
  const prepare = vi.spyOn(ctx.services.get('collapse'), 'prepare').mockRejectedValueOnce(new Error('missing track'));
  await expect(runtime.start(data.id)).rejects.toThrow('missing track');
  expect(ctx.state.state).toBe('caseIntro');
  expect(runtime.view().caseId).toBe('');
  await runtime.start(data.id);
  expect(prepare).toHaveBeenLastCalledWith(data.storm.trackUrl);
  expect(ctx.state.state).toBe('storm');
});

it('completes a storm on the game clock when effects are absent', async () => {
  const { ctx, runtime, data } = game();
  const play = vi.spyOn(ctx.services.get('collapse'), 'play');
  const phase = vi.fn();
  ctx.events.on('storm:phase', phase);
  await runtime.start(data.id);
  ctx.clock.step(239);
  expect(ctx.state.state).toBe('storm');
  ctx.clock.step(1);
  await Promise.resolve();
  expect(ctx.state.state).toBe('investigate');
  expect(play).toHaveBeenCalledOnce();
  expect(phase).not.toHaveBeenCalled();
});

it('loads and prepares at intro, plays once from storm entry, investigates, deduces, then replays at result', async () => {
  const { ctx, runtime, data } = stormGame();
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
    'load pump-house in caseIntro', 'light calm', 'focus 2,1,3', `prepare ${data.storm.trackUrl} in caseIntro`,
    'calm', 'volume 0.08', 'play in storm', 'light storm', 'build', 'volume 0.48', 'peak', 'volume 1',
    'settle', 'volume 0.28', 'light calm', 'after', 'volume 0', 'light dusk', 'play in caseResult',
  ]);
  expect(ctx.save.load().save.currentState).toBe('hub');
  expect(runtime.view().caseId).toBe('');
});
