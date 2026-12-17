import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CaseView } from '../case/schema';
import type { AudioService } from '../core/system';
import type { CaseText } from './case-text';
import type { UIStrings } from '../i18n';

export function Notebook({ view, copy, ui }: { ui: UIStrings; view: CaseView; copy: CaseText }) {
  const clues = view.clues.filter(c => c.found);
  const statements = view.statements.filter(s => s.heard);
  return <div class="salt-columns">
    <section><h2>{ui.clues}</h2>
      {clues.length ? <ul class="salt-cards">{clues.map(({ id }) => {
        const clue = copy.clue(id);
        return <li key={id}><h3>{clue.title}</h3><p>{clue.text}</p></li>;
      })}</ul> : <p>{ui.noClues}</p>}
    </section>
    <section><h2>{ui.statements}</h2>
      {statements.length ? <ul class="salt-cards">{statements.map(s =>
        <li key={s.id}><h3>{copy.speaker(s.characterId)}</h3><p>{copy.statement(s.id)}</p></li>,
      )}</ul> : <p>{ui.noStatements}</p>}
    </section>
  </div>;
}

export function Dialogue({ line, reduced, audio, next, backButton, ui }: {
  ui: UIStrings;
  line: { characterId: string; text: string }; reduced: boolean; audio: AudioService; next?: () => void;
  backButton: RefObject<HTMLButtonElement | null>;
}) {
  const { text, characterId } = line;
  const [length, setLength] = useState(0);
  const revealButton = useRef<HTMLButtonElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const complete = reduced || length >= text.length;
  function reveal(count: number) {
    if (count === text.length && document.activeElement === revealButton.current) {
      (nextButton.current ?? backButton.current)?.focus();
    }
    setLength(count);
  }
  useLayoutEffect(() => { audio.voice(characterId, text); }, [characterId, text, audio]);
  useEffect(() => {
    if (complete) return;
    const start = performance.now();
    const timer = window.setInterval(() => reveal(Math.min(text.length, Math.floor((performance.now() - start) / 24))), 24);
    return () => window.clearInterval(timer);
  }, [text, complete]);
  return <>
    <p class="salt-line">
      {complete ? text : <><span class="sr-only">{text}</span><span aria-hidden="true">{text.slice(0, length)}</span></>}
    </p>
    {!complete && <button ref={revealButton} onClick={() => reveal(text.length)}>{ui.showLine}</button>}
    {next && <button ref={nextButton} onClick={next}>{ui.nextLine}</button>}
  </>;
}
