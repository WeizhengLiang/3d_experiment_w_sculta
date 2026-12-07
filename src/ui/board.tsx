import { useRef, useState } from 'preact/hooks';
import type { CaseView, Link } from '../case/schema';
import type { CaseText } from './case-text';
import ui from './strings.en.json';

type Card = { kind: 'statement' | 'clue'; id: string };
export type Draft = { links: Link[]; cause: string };
export const blankBoard = (): Draft => ({ links: [], cause: '' });

export function Board({ view, copy, draft, change, submit, feedback }: {
  view: CaseView; copy: CaseText; draft: Draft; change: (next: Draft) => void;
  submit: () => void; feedback: string;
}) {
  const [selected, select] = useState<Card | null>(null);
  const dragged = useRef<Card | null>(null);
  const clues = view.clues.filter(c => c.found);
  const statements = view.statements.filter(s => s.heard);
  function link(a: Card, b: Card) {
    const statementId = a.kind === 'statement' ? a.id : b.id;
    const clueId = a.kind === 'clue' ? a.id : b.id;
    if (!draft.links.some(l => l.statementId === statementId && l.clueId === clueId)) {
      change({ ...draft, links: [...draft.links, { statementId, clueId }] });
    }
    select(null);
  }
  function card(item: Card, text: string) {
    const active = selected?.kind === item.kind && selected.id === item.id;
    return <button key={item.id} class="salt-evidence" draggable aria-pressed={active}
      onClick={() => {
        if (selected && selected.kind !== item.kind) link(selected, item);
        else select(active ? null : item);
      }}
      onDragStart={event => {
        event.dataTransfer!.setData('text/plain', item.id);
        event.dataTransfer!.effectAllowed = 'link';
        dragged.current = item;
      }}
      onDragOver={event => {
        if (dragged.current && dragged.current.kind !== item.kind) event.preventDefault();
      }}
      onDrop={event => {
        event.preventDefault();
        const from = dragged.current;
        if (from && from.kind !== item.kind && event.dataTransfer?.getData('text/plain') === from.id) {
          link(from, item);
        }
      }}
      onDragEnd={() => { dragged.current = null; }}>{text}</button>;
  }
  function linkLabel(pattern: string, l: Link) {
    return pattern.replace('{statement}', () => copy.statement(l.statementId)).replace('{clue}', () => copy.clue(l.clueId).title);
  }
  return <>
    <p>{ui.linkHelp}</p>
    <div class="salt-columns">
      <section><h2>{ui.statements}</h2>
        {statements.length ? statements.map(s => card({ kind: 'statement', id: s.id }, copy.statement(s.id))) : <p>{ui.noStatements}</p>}
      </section>
      <section><h2>{ui.clues}</h2>
        {clues.length ? clues.map(c => card({ kind: 'clue', id: c.id }, copy.clue(c.id).title)) : <p>{ui.noClues}</p>}
      </section>
    </div>
    <section><h2>{ui.links}</h2>
      <div aria-live="polite">
        {draft.links.length ? <ul class="salt-links">{draft.links.map(l =>
          <li key={JSON.stringify(l)}><span>{linkLabel(ui.linkPair, l)}</span>
            <button aria-label={linkLabel(ui.removeLink, l)} onClick={() => change({
              ...draft, links: draft.links.filter(other => other !== l),
            })}>{ui.remove}</button>
          </li>)}</ul> : <p>{ui.noLinks}</p>}
      </div>
    </section>
    <fieldset class="salt-causes"><legend>{ui.cause}</legend>
      {view.causes.map(c => <label key={c.id} class="salt-check">
        <input type="radio" name="salt-cause" value={c.id} checked={draft.cause === c.id}
          onChange={() => change({ ...draft, cause: c.id })} />
        {copy.cause(c.id)}
      </label>)}
    </fieldset>
    <button class="salt-primary" disabled={!draft.cause || !draft.links.length} onClick={submit}>{ui.submit}</button>
    <div role="status">{feedback && <p class="salt-feedback">{feedback}</p>}</div>
  </>;
}
