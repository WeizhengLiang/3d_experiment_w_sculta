import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { GameContext } from '../core/system';
import type { GameEvents } from '../core/events';
import type { GameStateId } from '../core/state';
import { settingsSchema, type Settings } from '../core/settings';
import { holdAtIntro } from '../case/flow';
import { Board, blankBoard } from './board';
import { caseText } from './catalog';
import { Credits, Ending, finaleCaseId, useCreditsScene } from './ending';
import { Dialogue, Notebook } from './evidence';
import { Hub } from './hub';
import { CaseIntro } from './intro';
import type { installLoading } from './loading';
import { SettingsPanel } from './settings';
import { Message } from './message';
import { uiStrings } from '../i18n';

type Layer = { kind: 'settings' | 'credits' | 'notebook' } | { kind: 'dialogue'; id: string };
/** The case being opened, or the last one opened. `resume` is the saved state that Continue restores. */
type Visit = { caseId: string; resume?: GameStateId; status: 'opening' | 'ready' | 'failed' };
const caseOne = 'pump-house';
// Continue from one of these goes back to the case without its intro.
const pastIntro: readonly GameStateId[] = ['storm', 'investigate', 'deduce', 'caseResult', 'pause'];
const skipsIntro = (visit: Visit | null) => !!visit?.resume && pastIntro.includes(visit.resume);
const focusable = 'button:enabled, input:enabled, select:enabled';

export function Overlay({ ctx, loading }: { ctx: GameContext; loading: ReturnType<typeof installLoading> }) {
  const runtime = ctx.services.get('caseRuntime');
  const audio = ctx.services.get('audio');
  const [settings, setSettings] = useState(() => ctx.settings.load());
  // Event handlers can run before the next render. They read and write these copies.
  const currentSettings = useRef(settings);
  const [saveError, setSaveError] = useState(false);
  const [state, setState] = useState(ctx.state.state);
  const [layer, setLayer] = useState<Layer | null>(null);
  const currentLayer = useRef(layer);
  currentLayer.current = layer;
  // True while play waits in pause behind a Settings panel: the storm, when Settings opened
  // while a continued case loaded, or an ending replay.
  const held = useRef(false);
  const [draft, setDraft] = useState(blankBoard);
  const [deduction, setDeduction] = useState<{ correct: boolean; feedbackId: string } | null>(null);
  const previousLayer = useRef<Layer | null>(null);
  const [visit, setVisit] = useState<Visit | null>(null);
  const [, refresh] = useState(0);
  const resumeState = useRef<GameStateId>('investigate');
  const savedDestination = useRef<GameStateId | undefined>(undefined);
  const focusAfterClose = useRef<string | undefined>(undefined);
  const beginShown = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const view = runtime.view();
  const ui = uiStrings(settings.language);
  // A case that failed to open has left the runtime. Its intro still names it.
  const copy = caseText(view.caseId || visit?.caseId || '', settings.language);
  const feedback = deduction && (copy.feedback(deduction.feedbackId) || (deduction.correct ? ui.correct : ui.incorrect));
  function openSettings() {
    previousLayer.current = layer;
    setLayer({ kind: 'settings' });
  }
  // The case runtime saves the state only while a case is open. An ending or credits continued
  // from a save have none.
  function saveState(currentState: GameStateId) {
    const { save } = ctx.save.load();
    if (save.currentState !== currentState) ctx.save.save({ ...save, currentState });
  }
  // Only pause stops a replay. Hold the ending there so it is not over when Settings closes.
  function openSettingsOverEnding() {
    openSettings();
    held.current = ctx.state.goto('pause');
  }
  const screen = layer?.kind ?? state;
  const statementId = layer?.kind === 'dialogue' ? layer.id : undefined;
  const textSize = Math.min(2, Math.max(1, settings.textSize));
  const fontSize = textSize + 'rem';
  const panel: GameEvents['ui:panel']['panel'] = screen === 'deduce' ? 'board' :
    screen === 'settings' || screen === 'notebook' || screen === 'dialogue' || screen === 'pause' ? screen : null;

  const modal = panel !== null || layer !== null;
  const failed = visit?.status === 'failed';
  // The first frames of the scene, and the first of the storm, can block the page while they are
  // prepared. The loading screen covers both. Offer no control until it has closed.
  const canBegin = screen === 'caseIntro' && visit?.status === 'ready' && !skipsIntro(visit) && !loading.visible();
  const preparing = state === 'storm' && loading.visible();

  function speak(id: string) {
    setLayer({ kind: 'dialogue', id });
    runtime.hear(id);
  }
  function talkTo(characterId: string) {
    const lines = runtime.view().statements.filter(s => s.characterId === characterId && s.unlocked);
    const first = lines.find(s => !s.heard) ?? lines[0];
    if (first) speak(first.id);
  }

  useLayoutEffect(() => {
    let unlocked = false;
    function onActivate(event: MouseEvent) {
      if (!unlocked) {
        unlocked = true;
        void audio.unlock().catch(() => { unlocked = false; });
      }
      if (event.target instanceof Element && event.target.closest('button')) audio.ui('select');
    }
    ctx.uiRoot.addEventListener('click', onActivate, true);
    const off = [
      holdAtIntro(ctx),
      loading.onHide(() => refresh(n => n + 1)),
      ctx.events.on('state:change', ({ from, to }) => {
        if (to === 'pause') resumeState.current = from;
        else held.current = false;
        // The case runtime has saved the new state, if a case is open. Its result and pause do not
        // say which case they belong to. The ending follows the final result and waits behind
        // Settings, so save it by name in both. Otherwise Continue would open the first case.
        const finalResult = to === 'caseResult' && runtime.view().caseId === finaleCaseId;
        if (finalResult || to === 'ending' || (from === 'ending' && to === 'pause')) saveState('ending');
        if (to === 'credits' || (from === 'credits' && to === 'hub')) saveState(to);
        setState(to);
        previousLayer.current = null;
        setLayer(current => current?.kind === 'settings' ? current : null);
        // Settings stays open while a continued case loads. Hold the storm until it closes, so
        // the player still sees the collapse that leaves the evidence.
        if (from === 'caseIntro' && to === 'storm' && currentLayer.current?.kind === 'settings') {
          held.current = ctx.state.goto('pause');
        }
        // Let the case flow finish its storm and settle the evidence before reopening a saved panel.
        if (to === 'investigate') {
          const destination = savedDestination.current;
          savedDestination.current = undefined;
          if (destination === 'deduce' || destination === 'caseResult') ctx.state.goto('deduce');
          if (destination === 'caseResult' && runtime.view().solved) ctx.state.goto('caseResult');
          if (destination === 'pause') ctx.state.goto('pause');
        }
      }),
      ctx.events.on('case:start', () => {
        setDraft(blankBoard());
        setDeduction(null);
        refresh(n => n + 1);
      }),
      ctx.events.on('clue:found', () => refresh(n => n + 1)),
      ctx.events.on('statement:heard', ({ caseId, statementId }) => {
        if (ctx.state.state === 'investigate' && caseId === runtime.view().caseId) {
          refresh(n => n + 1);
          setLayer(current => !current || current.kind === 'dialogue' ? { kind: 'dialogue', id: statementId } : current);
        }
      }),
      ctx.events.on('deduction:result', ({ caseId, correct, feedbackId }) => {
        if (caseId === runtime.view().caseId) setDeduction({ correct, feedbackId });
      }),
      ctx.events.on('settings:change', ({ settings }) => {
        currentSettings.current = settings;
        setSettings(settings);
      }),
    ];
    return () => {
      off.forEach(stop => stop());
      ctx.uiRoot.removeEventListener('click', onActivate, true);
      ctx.events.emit({ type: 'ui:panel', payload: { panel: null } });
    };
  }, [ctx, runtime, audio, loading]);

  // Settings can open over the credits without reloading the scene behind them.
  useCreditsScene(ctx, state === 'credits');

  useLayoutEffect(() => {
    if (screen !== 'investigate') return;
    return ctx.events.on('pick:select', ({ objectId }) => talkTo(objectId));
  }, [ctx, runtime, screen]);

  useLayoutEffect(() => {
    ctx.events.emit({ type: 'ui:panel', payload: { panel } });
  }, [ctx, panel]);

  useLayoutEffect(() => {
    const element = root.current;
    if (!element) return;
    // Begin takes focus when it first shows, even if Settings covered its arrival.
    const wanted = canBegin && !beginShown.current ? 'begin' : focusAfterClose.current;
    beginShown.current ||= canBegin;
    const target = Array.from(element.querySelectorAll<HTMLElement>('[data-action]'))
      .find(el => el.dataset.action === wanted);
    (target ?? element.querySelector<HTMLElement>('[tabindex="-1"]'))?.focus({ preventScroll: true });
    focusAfterClose.current = undefined;
  }, [screen, statementId, canBegin, preparing]);

  function back() {
    if (layer?.kind === 'settings' && held.current && state === 'pause') {
      focusAfterClose.current = 'settings';
      setLayer(null);
      ctx.state.goto(resumeState.current);
    } else if (layer?.kind === 'settings' && previousLayer.current) {
      focusAfterClose.current = 'settings';
      setLayer(previousLayer.current);
      previousLayer.current = null;
    } else if (layer) {
      focusAfterClose.current = layer.kind === 'dialogue' ? 'talk-' + statement?.characterId : layer.kind;
      setLayer(null);
    } else if (state === 'pause') {
      focusAfterClose.current = 'pause';
      ctx.state.goto(resumeState.current);
    } else if (state === 'deduce') {
      focusAfterClose.current = 'board';
      ctx.state.goto('investigate');
    } else if (state === 'investigate' || (state === 'storm' && !preparing)) {
      ctx.state.goto('pause');
    }
  }
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.key === 'Escape' && (layer || ['pause', 'deduce', 'storm', 'investigate'].includes(state))) {
        event.preventDefault();
        if (!event.repeat) back();
      }
      if (event.key !== 'Tab' || !root.current || !modal) return;
      const buttons = root.current.querySelectorAll<HTMLElement>(focusable);
      const first = buttons[0], last = buttons[buttons.length - 1];
      if (!root.current.contains(document.activeElement)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      } else if ((event.shiftKey && (document.activeElement === first || document.activeElement?.id === 'salt-heading')) || (!event.shiftKey && document.activeElement === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first)?.focus();
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  function changeSettings(next: Settings) {
    const validated = settingsSchema.parse(next);
    setSaveError(!ctx.settings.save(validated));
    ctx.events.emit({ type: 'settings:change', payload: { settings: validated } });
  }
  function changeLanguage(language: string) {
    changeSettings({ ...currentSettings.current, language });
  }

  function enterHub() {
    if (ctx.state.state === 'title') ctx.state.goto('hub');
  }
  // The final case is already solved, so its ending and the credits open without it.
  function continueFinale(saved: 'ending' | 'credits') {
    enterHub();
    ctx.state.goto(saved);
  }

  // From the hub, a failed load stays on the hub and the hub reports it.
  async function start(resume?: GameStateId, caseId = caseOne, fromHub = false): Promise<boolean> {
    if (visit?.status === 'opening') return false;
    enterHub();
    if (resume === 'hub') return true;
    const opening: Visit = { caseId, resume, status: 'opening' };
    setVisit(opening);
    savedDestination.current = resume;
    beginShown.current = false;
    try {
      await runtime.start(caseId);
      // A runtime may accept the case while leaving its intro transition to the caller.
      if (ctx.state.state === 'hub') ctx.state.goto('caseIntro', { caseId });
      if (!runtime.view().caseId) throw new Error(`Case ${caseId} did not open.`);
    } catch {
      loading.dismiss();
      savedDestination.current = undefined;
      // The hub reports a failure only while it is still on screen.
      setVisit(fromHub && ctx.state.state === 'hub' ? null : { ...opening, status: 'failed' });
      return false;
    }
    setVisit({ ...opening, status: 'ready' });
    loading.caseReady();
    if (skipsIntro(opening)) ctx.state.goto('storm');
    return true;
  }

  function action(label: ComponentChildren, run: () => void, id?: string, primary = false) {
    return <button key={id ?? (typeof label === 'string' ? label : undefined)} class={primary ? 'salt-primary' : undefined} data-action={id}
      onClick={run}>{label}</button>;
  }
  const statement = view.statements.find(s => s.id === statementId);
  const hub = state === 'hub' && !failed && <div
    style={{ display: screen === 'hub' ? 'contents' : 'none' }} ref={screen === 'hub' ? root : undefined}>
    <Hub language={settings.language} textSize={textSize} settings={openSettings} ctx={ctx}
      warmCase={loading.warm} startCase={async id => {
        if (!await start(undefined, id, true)) throw new Error(`Case ${id} did not open.`);
      }} />
  </div>;
  // The ending keeps its place in the replays while Settings holds it in pause.
  const ending = (state === 'ending' || (state === 'pause' && resumeState.current === 'ending')) && <div
    style={{ display: screen === 'ending' ? 'contents' : 'none' }} ref={screen === 'ending' ? root : undefined}>
    <Ending ctx={ctx} ui={ui} language={settings.language} fontSize={fontSize} settings={openSettingsOverEnding} />
  </div>;
  let heading: string;
  let body: ComponentChildren;
  let close = false;
  switch (screen) {
    case 'boot': return null;
    case 'title': {
      const { save } = ctx.save.load();
      const canContinue = save.currentState !== 'boot' || save.casesSolved.length > 0 ||
        Object.keys(save.cluesFound).length > 0 || Object.keys(save.statementsHeard).length > 0;
      heading = ui.title;
      body = <div class="salt-menu">
        {action(ui.start, enterHub, 'start', true)}
        {canContinue && action(ui.continue, () => {
          const saved = save.currentState;
          if (saved === 'ending' || saved === 'credits') continueFinale(saved);
          else void start(saved);
        })}
        {action(ui.settings, openSettings, 'settings')}
        {action(ui.credits, () => setLayer({ kind: 'credits' }), 'credits')}
      </div>;
      break;
    }
    case 'credits':
      heading = ui.credits;
      body = <><Credits ui={ui} language={settings.language} finale={state === 'credits'} />
        {!layer && action(ui.returnHub, () => ctx.state.goto('hub'), 'return', true)}</>;
      close = !!layer;
      break;
    case 'settings':
      heading = ui.settings;
      close = true;
      body = <SettingsPanel settings={{ ...settings, textSize }} change={changeSettings} changeLanguage={changeLanguage}
        saveError={saveError} />;
      break;
    case 'pause':
      heading = ui.paused;
      body = <div class="salt-menu">
        {action(ui.resume, back, 'resume', true)}
        {action(ui.settings, openSettings, 'settings')}
      </div>;
      break;
    case 'caseIntro':
    case 'hub':
      heading = screen === 'hub' ? ui.hub : skipsIntro(visit) ? ui.loading : copy.title;
      body = failed ? <><p role="alert">{ui.loadError}</p>
        <div class="salt-menu">
          {action(ui.retry, () => void start(visit.resume, visit.caseId), 'retry', true)}
          {screen === 'caseIntro' && action(ui.returnHub, () => {
            setVisit(null);
            ctx.state.goto('hub');
          }, 'return')}
        </div></> : <CaseIntro ui={ui} intro={skipsIntro(visit) ? '' : copy.intro} ready={canBegin}
          begin={() => ctx.state.goto('storm')} />;
      break;
    case 'storm':
    case 'investigate': {
      if (preparing) return null;
      const witnesses = new Set(view.statements.filter(s => s.unlocked).map(s => s.characterId));
      return <div ref={root} class="salt-ui salt-tools" style={{ fontSize }}>
        <nav class="salt-toolbar" aria-label={ui.investigate} tabIndex={-1}>
          {screen === 'investigate' && <>
            {action(ui.explore, () => ctx.renderer.domElement.focus(), 'explore')}
            {action(ui.notebook, () => setLayer({ kind: 'notebook' }), 'notebook')}
            {[...witnesses].map(id => action(<Message pattern={ui.talk} values={{ speaker: copy.speaker(id) }} />,
              () => talkTo(id), 'talk-' + id))}
            {action(ui.board, () => ctx.state.goto('deduce'), 'board')}
          </>}
          {action(ui.pause, () => ctx.state.goto('pause'), 'pause')}
        </nav>
      </div>;
    }
    case 'notebook':
      heading = ui.notebook;
      close = true;
      body = <Notebook ui={ui} view={view} copy={copy} />;
      break;
    case 'dialogue': {
      heading = statement ? copy.speaker(statement.characterId) : ui.dialogue;
      close = true;
      const lines = view.statements.filter(s => s.unlocked && s.characterId === statement?.characterId);
      const next = lines[lines.findIndex(s => s.id === statement?.id) + 1];
      body = statement && <Dialogue ui={ui} key={statement.id} line={{ characterId: statement.characterId, text: copy.statement(statement.id) }}
        reduced={settings.reducedMotion || matchMedia('(prefers-reduced-motion: reduce)').matches}
        audio={audio} next={next ? () => speak(next.id) : undefined} backButton={backButton} />;
      break;
    }
    case 'deduce':
      heading = ui.board;
      close = true;
      body = <Board language={settings.language} ui={ui} view={view} copy={copy} draft={draft} change={next => { setDraft(next); setDeduction(null); }}
        feedback={feedback ?? ''} submit={() => {
          const result = runtime.submit(draft.cause, draft.links);
          setDeduction(result);
          if (result.correct && ctx.state.state === 'deduce') ctx.state.goto('caseResult');
        }} />;
      break;
    case 'caseResult':
      heading = ui.result;
      body = <><p class="salt-line">{feedback || ui.correct}</p>
        {view.caseId === finaleCaseId
          ? action(ui.continue, () => ctx.state.goto('ending'), 'ending', true)
          : action(ui.returnHub, () => ctx.state.goto('hub'), 'return', true)}</>;
      break;
    case 'ending':
      // The ending renders itself below, and stays mounted under a Settings panel.
      heading = ui.title;
      break;
  }
  const stageOwned = (screen === 'hub' && hub) || (screen === 'ending' && ending);

  return <>{hub}{ending}{stageOwned ? null : <div ref={root} class={'salt-ui salt-stage salt-' + screen} style={{ fontSize }}>
    <section key={screen} class="salt-paper" aria-labelledby="salt-heading"
      role={modal ? 'dialog' : undefined} aria-modal={modal || undefined}>
      <header><h1 id="salt-heading" tabIndex={-1}>{heading}</h1></header>
      {body}
      {['caseResult', 'caseIntro', 'hub', 'credits', 'notebook', 'dialogue'].includes(screen) &&
        action(ui.settings, openSettings, 'settings')}
      {close && <div class="salt-back">
        <button ref={backButton} onClick={back}>{ui.back}</button>
        {screen === 'deduce' && action(ui.pause, () => ctx.state.goto('pause'), 'pause')}
      </div>}
    </section>
  </div>}</>;
}
