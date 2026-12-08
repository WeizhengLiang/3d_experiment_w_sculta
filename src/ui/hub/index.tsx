import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import strings from '../../../content/strings/en.json';
import { loadHub } from '../../case/hub';
import type { GameContext } from '../../core/system';
import ui from '../strings.en.json';
import './hub.css';

const text: Record<string, string> = strings;
type Markers = Awaited<ReturnType<typeof loadHub>>;

export function Hub({ ctx, startCase }: { ctx: GameContext; startCase: (caseId: string) => Promise<void> }) {
  const [markers, setMarkers] = useState<Markers>([]);
  const [attempt, setAttempt] = useState(0);
  const [loadError, setLoadError] = useState(false);
  const [caseError, setCaseError] = useState(false);
  const [opening, setOpening] = useState(false);
  const [textSize] = useState(() => Math.min(2, Math.max(1, ctx.settings.load().textSize)));
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useLayoutEffect(() => {
    const canvas = ctx.renderer.domElement;
    const original = canvas.getAttribute('aria-label');
    canvas.setAttribute('aria-label', ui.hub);
    heading.current?.focus({ preventScroll: true });
    return () => {
      if (original === null) canvas.removeAttribute('aria-label');
      else canvas.setAttribute('aria-label', original);
    };
  }, [ctx]);
  useEffect(() => {
    let active = true;
    setLoadError(false);
    loadHub(ctx.services.get('diorama'), ctx.save.load().save).then(
      next => { if (active) setMarkers(next); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [ctx, attempt]);

  async function select(marker: Markers[number]) {
    if (ctx.state.state !== 'hub' || pending.current || marker.state === 'locked') return;
    pending.current = true;
    setOpening(true);
    setCaseError(false);
    try {
      await startCase(marker.caseId);
    } catch {
      setCaseError(true);
    } finally {
      pending.current = false;
      setOpening(false);
    }
  }
  useEffect(() => ctx.events.on('pick:select', ({ objectId }) => {
    const marker = markers.find(item => item.modelId === objectId);
    if (marker) void select(marker);
  }), [ctx, markers, startCase]);

  const latestChange = markers.filter(marker => marker.state === 'solved').at(-1);
  return <section class="salt-ui works-hub" aria-labelledby="works-heading"
    style={{ fontSize: textSize + 'rem' }}>
    <header>
      <h1 ref={heading} id="works-heading" tabIndex={-1}>{ui.hub}</h1>
      {latestChange && <p>{text[latestChange.changeTextId]}</p>}
    </header>
    <div class="works-routes">
      {loadError ? <div><p role="alert">{strings['hub.loadError']}</p>
        <button onClick={() => setAttempt(n => n + 1)}>{ui.retry}</button>
      </div> : !markers.length ? <p role="status">{strings['hub.loading']}</p> : <>
        {caseError && <p role="alert">{ui.loadError}</p>}
        <div class="works-markers">
          {markers.map(marker => <button key={marker.caseId} data-state={marker.state}
            aria-disabled={marker.state === 'locked' || opening} onClick={() => void select(marker)}>
            <strong>{text[marker.titleId]}</strong>{' '}
            <span>{text['hub.' + marker.state]}</span>
          </button>)}
        </div>
      </>}
    </div>
  </section>;
}
