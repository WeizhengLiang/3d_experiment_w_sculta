import { render } from 'preact';
import type { GameSystem } from '../../../src/core/system';
import { Hub } from '../../../src/ui/hub';
import { Overlay } from '../../../src/ui/overlay';
import '../../../src/ui/overlay.css';

// Mount the hub on the real state's boundary until the title overlay imports it.
// All game services, case screens, saves and diorama assets are the shipped ones.
export default {
  id: 'ui', order: 100,
  init(ctx) {
    const draw = () => {
      render(ctx.state.state === 'hub'
        ? <Hub ctx={ctx} startCase={id => ctx.services.get('caseRuntime').start(id)} />
        : <Overlay ctx={ctx} />, ctx.uiRoot);
    };
    ctx.renderer.domElement.before(ctx.uiRoot);
    ctx.events.on('state:change', draw);
    draw();
  },
} satisfies GameSystem;
