import type { GameSystem } from '../core/system';
import { CaseRuntime, type CaseLoader } from './runtime';

export function createCaseSystem(load: CaseLoader = async id => (await import('./lib/catalog')).loadCase(id)) {
  let runtime: CaseRuntime | undefined;
  return {
    id: 'case', order: 20,
    init(ctx) {
      runtime = new CaseRuntime(ctx, load);
      ctx.services.provide('caseRuntime', runtime);
    },
    fixedUpdate(_ctx, stepS) { runtime?.fixedUpdate(stepS); },
    dispose() { runtime?.dispose(); },
  } satisfies GameSystem;
}

export default createCaseSystem();
