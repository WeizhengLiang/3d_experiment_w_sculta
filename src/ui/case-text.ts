import type { Case } from '../case/schema';
import { uiStrings } from '../i18n';

// The runtime owns discovery and validation. The catalogue supplies only display text.
export function makeCaseText(cases: Case[], strings: Record<string, string>, ui = uiStrings('en')) {
  function read(key: string | undefined, fallback: string) {
    return key && Object.hasOwn(strings, key) ? strings[key] : fallback;
  }
  return (id: string) => {
    const data = cases.find(c => c.id === id);
    return {
      title: read(data?.title, ui.loading),
      intro: read(data?.introTextId, ''),
      clue(id: string) {
        const clue = data?.clues.find(c => c.id === id);
        return { title: read(clue?.titleId, ui.clue), text: read(clue?.textId, '') };
      },
      speaker: (id: string) => read(data?.characters.find(c => c.id === id)?.nameId, ui.witness),
      statement: (id: string) => read(data?.statements.find(s => s.id === id)?.textId, ui.statement),
      cause: (id: string) => read(data?.causes.find(c => c.id === id)?.textId, ui.cause),
      feedback: (id: string) => read(data?.feedback.find(f => f.id === id)?.textId ?? id, ''),
    };
  };
}

export type CaseText = ReturnType<ReturnType<typeof makeCaseText>>;
