import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { contentStrings } from '../../i18n/content';
import { hubCases, loadHub } from '../../case/hub';
import type { GameContext } from '../../core/system';
import { uiStrings } from '../../i18n';
import './hub.css';


export function Hub({ ctx, startCase, warmCase, language, textSize, settings }: {
  language: string; textSize: number; settings: () => void;
  ctx: GameContext;
  startCase: (caseId: string) => Promise<void>;
  warmCase: (id: string | undefined) => void;
}) {
  const ui = uiStrings(language);
  const text = contentStrings(language);
  const [progress] = useState(() => ctx.save.load().save);
  const markers = useMemo(() => hubCases(progress), [progress]);
  const [attempt, setAttempt] = useState(0);
  const [sceneState, setSceneState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [caseError, setCaseError] = useState(false);
  const [opening, setOpening] = useState(false);
  const pending = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    warmCase(markers.find(marker => marker.state === 'open')?.caseId);
  }, [markers, warmCase]);

  useLayoutEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [ctx]);
  useLayoutEffect(() => {
    let active = true;
    setSceneState('loading');
    loadHub(ctx.services.get('diorama'), progress).then(
      () => { if (active) setSceneState('ready'); },
      () => { if (active) setSceneState('error'); },
    );
    return () => { active = false; };
  }, [ctx, progress, attempt]);

  async function select(marker: (typeof markers)[number]) {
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
      {sceneState === 'loading' && <p role="status">{text['hub.loading']}</p>}
      {sceneState === 'error' && <div><p role="alert">{text['hub.loadError']}</p>
        <button onClick={() => setAttempt(n => n + 1)}>{ui.retry}</button>
      </div>}
      {caseError && <p role="alert">{ui.loadError}</p>}
      <div class="works-markers">
        {markers.map(marker => <button key={marker.caseId} data-state={marker.state}
          aria-disabled={marker.state === 'locked' || opening} onClick={() => void select(marker)}>
          <strong>{text[marker.titleId]}</strong>{' '}
          <span>{text['hub.' + marker.state]}</span>
        </button>)}
      </div>
    </div>
    <button class="works-settings" data-action="settings" onClick={settings}>{ui.settings}</button>
  </section>;
}
