import type { GameSystem } from '../core/system';

export default {
  id: 'case', order: 20,
  init({ services }) {
    services.provide('caseRuntime', {
      async start() {},
      view: () => ({ caseId: '', clues: [], statements: [], causes: [], solved: false }),
      findClue() {},
      hear() {},
      submit: () => ({ correct: false, feedbackId: '', wrongLinks: [] }),
    });
  },
} satisfies GameSystem;
