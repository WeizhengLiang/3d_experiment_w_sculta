import type { GameSystem } from '../../../src/core/system';
import type { CaseView } from '../../../src/case/schema';
import { data } from './data';

export const caseSystem: GameSystem = {
  id: 'case', order: 20,
  init(ctx) {
    // The fixture has a stationary diorama. Draw scene changes once so software
    // WebGL doesn't compete with keyboard input, pointer actions and axe scans.
    let pendingFrame = 0;
    const redraw = () => {
      cancelAnimationFrame(pendingFrame);
      pendingFrame = requestAnimationFrame(() => window.__salt!.step(0));
    };
    ctx.events.on('state:change', redraw);
    ctx.events.on('pick:hover', redraw);
    const options = new URLSearchParams(location.search);
    // Begin waits for the first frames of a loaded case, and nothing else draws them here.
    function drawPicture() {
      if (ctx.state.state !== 'caseIntro' || document.querySelector<HTMLElement>('.salt-loading')!.hidden) return;
      window.__salt!.step(0);
      requestAnimationFrame(drawPicture);
    }
    // The storm ends at once here, unless a test holds it.
    ctx.events.on('state:change', ({ from, to }) => {
      if (from !== 'caseIntro' || to !== 'storm') return;
      if (!options.has('holdStorm')) ctx.state.goto('investigate');
    });
    const view: CaseView = {
      caseId: data.id, solved: ctx.save.load().save.casesSolved.includes(data.id),
      clues: data.clues.map(({ id }) => ({ id, found: id === 'latch' })),
      statements: data.statements.map(({ id, characterId }) => ({
        id, characterId, heard: false, unlocked: true,
      })),
      causes: data.causes.map(({ id }) => ({ id })),
    };
    ctx.services.provide('caseRuntime', {
      async start(caseId) {
        if (caseId !== data.id) throw new Error('Unexpected case ' + caseId);
        ctx.state.goto('caseIntro');
        ctx.events.emit({ type: 'case:start', payload: { caseId } });
        // Like the game's own flow, this leaves a loaded case at its intro.
        await ctx.services.get('diorama').load(data.dioramaId);
        // Let a redraw from before the load pass, so that it does not count as the picture.
        await new Promise(requestAnimationFrame);
        // A test that holds the picture draws it with the game hook.
        if (options.has('holdPicture')) ctx.uiRoot.dataset.loadedCase = caseId;
        else requestAnimationFrame(drawPicture);
      },
      view: () => structuredClone(view),
      findClue() {},
      hear(statementId) {
        const line = view.statements.find(s => s.id === statementId && s.unlocked);
        if (line && !line.heard) {
          line.heard = true;
          ctx.events.emit({ type: 'statement:heard', payload: { caseId: data.id, statementId } });
        }
      },
      submit(causeId, links) {
        if (ctx.state.state !== 'deduce') throw new Error('Board submitted outside deduce');
        const correct = causeId === 'wind' && links.length === 1 &&
          links[0].statementId === 'locked' && links[0].clueId === 'latch';
        const feedbackId = correct ? 'correct' : 'retry';
        ctx.events.emit({ type: 'deduction:submit', payload: { caseId: data.id, causeId, links } });
        if (correct) {
          view.solved = true;
          ctx.state.goto('caseResult');
        }
        ctx.events.emit({ type: 'deduction:result', payload: { caseId: data.id, correct, feedbackId } });
        return { correct, feedbackId, wrongLinks: [] };
      },
    });
  },
  frame({ renderer }) {
    void renderer.setAnimationLoop(null);
  },
};

export const audioSystem: GameSystem = {
  id: 'audio', order: 95,
  init({ services }) {
    services.provide('audio', {
      async unlock() {}, setStormIntensity() {}, ui() {},
      voice(characterId, text) { console.info('voice', characterId, text); },
    });
  },
};
