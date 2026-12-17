import { useRef, useState } from 'preact/hooks';
import type { CaseView, Link } from '../case/schema';
import type { CaseText } from './case-text';
import { Message } from './message';
import { format, number, type UIStrings } from '../i18n';

type Card = { kind: 'statement' | 'clue'; id: string };
export type Draft = { links: Link[]; cause: string };
export const blankBoard = (): Draft => ({ links: [], cause: '' });

export function Board({ view, copy, draft, change, submit, feedback, ui, language }: {
  language: string; ui: UIStrings;
  view: CaseView; copy: CaseText; draft: Draft; change: (next: Draft) => void;
  submit: () => void; feedback: string;
}) {
  const [selected, select] = useState<Card | null>(null);
  const ignorePointerClick = useRef(false);
  const linksHeading = useRef<HTMLHeadingElement>(null);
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
    return <button key={item.id} class="salt-evidence" aria-pressed={active}
      data-kind={item.kind} data-evidence={item.id}
      onClick={event => {
        if (event.detail > 0 && ignorePointerClick.current) return;
        if (selected && selected.kind !== item.kind) link(selected, item);
        else select(active ? null : item);
      }}
      onPointerDown={event => {
        if (!event.isPrimary || event.button !== 0) return;
        ignorePointerClick.current = false;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerUp={event => {
        if (!event.isPrimary || event.button !== 0 || !event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLButtonElement>('button[data-evidence]');
        // Pointer capture delivers the following click to the source even when released elsewhere.
        ignorePointerClick.current = target !== event.currentTarget;
        const otherKind = item.kind === 'statement' ? 'clue' : 'statement';
        if (target?.dataset.kind === otherKind && target.dataset.evidence) {
          link(item, { kind: otherKind, id: target.dataset.evidence });
        }
      }}>{item.kind === 'statement' && references.has(item.id) &&
        <small class="salt-reference">{references.get(item.id)}</small>}{text}</button>;
  }
  // A full Chinese quotation can be wider than the board. Give each statement
  // a stable witness/line reference on both its card and its linked row.
  const references = new Map<string, string>();
  if (language === 'zh-Hans') {
    const lines = new Map<string, number>();
    for (const statement of view.statements) {
      const index = (lines.get(statement.characterId) ?? 0) + 1;
      lines.set(statement.characterId, index);
      references.set(statement.id, format(ui.statementReference, {
        speaker: copy.speaker(statement.characterId), number: number(index, language),
      }));
    }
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
    <section><h2 ref={linksHeading} tabIndex={-1}>{ui.links}</h2>
      <div aria-live="polite">
        {draft.links.length ? <ul class="salt-links">{draft.links.map(l =>
          <li key={JSON.stringify(l)}><span><Message pattern={ui.linkPair} values={{
            statement: references.get(l.statementId) ?? copy.statement(l.statementId), clue: copy.clue(l.clueId).title,
          }} /></span>
            <button aria-label={format(ui.removeLink, { statement: copy.statement(l.statementId), clue: copy.clue(l.clueId).title })} onClick={event => {
              const row = event.currentTarget.closest('li');
              const neighbour = row?.nextElementSibling ?? row?.previousElementSibling;
              (neighbour?.querySelector('button') ?? linksHeading.current)?.focus();
              change({ ...draft, links: draft.links.filter(other => other !== l) });
            }}>{ui.remove}</button>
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
