import { useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { loadHub } from '../../case/hub';
import type { GameContext } from '../../core/system';
import type { CollapseTrack } from '../../physics/track';
import type { UIStrings } from '../../i18n';
import { contentStrings } from '../../i18n/content';
import { authoredCredits, condenseTrack, creditSections, endingCards, epilogueId, replayPace } from './data';
import { collapseReach, frameReplay, type Box } from './framing';
import './ending.css';

export { finaleCaseId } from './data';

type Replay = 'loading' | 'playing' | 'done' | 'failed';

/**
 * The ending, after the final case: each case's true cause replays in its own diorama.
 * The player moves on with Next. The last Next rolls the credits.
 */
export function Ending({ ctx, ui, language, fontSize, settings }: {
  ctx: GameContext; ui: UIStrings; language: string; fontSize: string; settings: () => void;
}) {
  const cards = useMemo(endingCards, []);
  const [index, setIndex] = useState(0);
  const [replay, setReplay] = useState<Replay>('loading');
  const [reach, setReach] = useState<Box | null>(null);
  const caption = useRef<HTMLElement>(null);
  const explanation = useRef<HTMLDivElement>(null);
  const card = cards[index];
  const text = contentStrings(language);
  const last = index === cards.length - 1;

  // The cards share one element, so that a screen reader announces each change. Start each at its title.
  useLayoutEffect(() => { explanation.current!.scrollTop = 0; }, [card]);

  useLayoutEffect(() => {
    let active = true;
    setReplay('loading');
    const { services, camera } = ctx;
    const collapse = services.get('collapse');
    async function show() {
      // Preparing clears the shards of the previous replay before its diorama goes.
      let recording!: CollapseTrack;
      const ready = collapse.prepare(card.trackUrl, track => { recording = condenseTrack(track, replayPace); });
      await Promise.all([services.get('diorama').load(card.dioramaId), ready]);
      if (!active) return;
      setReach(collapseReach(recording, camera));
      // The ending is for watching. Nothing in the scene is a target.
      services.get('picking').setClickable([]);
      services.get('look').setLight('dusk');
      setReplay('playing');
      await collapse.play();
      if (active) setReplay('done');
    }
    show().catch(error => {
      if (!active) return;
      console.warn(`The ending could not replay ${card.caseId}.`, error);
      setReplay('failed');
    });
    return () => { active = false; };
  }, [ctx, card]);

  // The player cannot turn the camera here, so the caption must never cover the evidence.
  useLayoutEffect(() => {
    if (!reach) return;
    const { camera, renderer: { domElement: canvas } } = ctx;
    const fit = () => {
      const box = caption.current!.getBoundingClientRect();
      // Settings hides the caption. Keep the picture until it returns.
      if (box.width) frameReplay(camera, reach, { width: canvas.clientWidth, height: canvas.clientHeight }, box);
    };
    const resized = new ResizeObserver(fit);
    resized.observe(caption.current!);
    // The game's own listener came first, so the camera already has the new window's proportions.
    window.addEventListener('resize', fit);
    fit();
    return () => {
      resized.disconnect();
      window.removeEventListener('resize', fit);
      camera.clearViewOffset();
    };
  }, [ctx, reach]);

  function next() {
    // Leave an unfinished replay as it is. The next card's prepare and the credits both clear
    // it, while settling it here would fire every remaining break at once.
    if (last) ctx.state.goto('credits');
    else setIndex(index + 1);
  }

  return <div class="salt-ui salt-stage salt-ending" style={{ fontSize }}>
    <section ref={caption} class="salt-paper" aria-labelledby="salt-ending-heading" data-card={card.caseId} data-replay={replay}>
      {/* The replay is the picture. The card stays a caption beside it, or below it in a tall window. */}
      <h1 id="salt-ending-heading" class="sr-only" tabIndex={-1}>{ui.title}</h1>
      {/* Large text scrolls here, so the keyboard must be able to reach it. */}
      <div ref={explanation} class="salt-ending-card" role="region" aria-labelledby="salt-ending-place" aria-live="polite" tabIndex={0}>
        <p id="salt-ending-place" class="salt-ending-place">{text[card.titleId]}</p>
        <p class="salt-ending-label">{ui.trueCause}</p>
        <p class="salt-line">{text[card.causeTextId]}</p>
        <p>{text[card.noteId]}</p>
      </div>
      {replay === 'loading' && <p role="status">{ui.replayLoading}</p>}
      {replay === 'failed' && <p role="alert">{ui.replayFailed}</p>}
      <div class="salt-ending-actions">
        <button class="salt-primary" data-action="ending-next" onClick={next}>{last ? ui.credits : ui.nextScene}</button>
        <button data-action="settings" onClick={settings}>{ui.settings}</button>
      </div>
    </section>
  </div>;
}

/** At the end of the game the credits roll over the salt works, as the last case left it. */
export function useCreditsScene(ctx: GameContext, rolling: boolean) {
  useLayoutEffect(() => {
    if (!rolling) return;
    let active = true;
    loadHub(ctx.services.get('diorama'), ctx.save.load().save).then(
      // The routes open from the hub screen, not from behind the credits.
      () => { if (active) ctx.services.get('picking').setClickable([]); },
      error => { if (active) console.warn('The salt works could not be shown behind the credits.', error); },
    );
    return () => { active = false; };
  }, [ctx, rolling]);
}

/**
 * The credits, from `content/credits.json` when it exists. The font licences always show.
 * At the end of the game the closing line comes first.
 */
export function Credits({ ui, language, finale }: { ui: UIStrings; language: string; finale: boolean }) {
  const sections = useMemo(() => creditSections(authoredCredits, language), [language]);
  return <>
    {finale && <>
      <p class="salt-line">{contentStrings(language)[epilogueId]}</p>
      <p>{ui.thanks}</p>
    </>}
    {sections?.map((section, i) => <section key={i} class="salt-credits-section">
      {section.title && <h2>{section.title}</h2>}
      {section.lines.map((line, j) => <p key={j}>{line}</p>)}
    </section>)}
    <p>{ui.creditText}</p>
    <p>{ui.chineseFontCredit}</p>
    {!sections && <p>{ui.moreCredits}</p>}
  </>;
}
