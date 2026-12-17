import { useEffect, useRef, useState } from 'preact/hooks';
import { prepareContent } from '../i18n/content';
import { languages, uiStrings } from '../i18n';

export function LanguageControl({ language, change }: { language: string; change: (language: string) => void }) {
  const onChange = useRef(change);
  onChange.current = change;
  const selection = useRef(0);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => { selection.current++; }, []);
  async function select(value: string) {
    const request = ++selection.current;
    setFailed(false);
    try {
      await prepareContent(value);
      if (request === selection.current) onChange.current(value);
    } catch {
      if (request === selection.current) setFailed(true);
    }
  }
  return <label class="salt-select">{uiStrings(language).language}
    <select value={language} onChange={event => {
      const value = event.currentTarget.value;
      event.currentTarget.value = language;
      void select(value);
    }}>
      {languages.map(code => <option key={code} value={code} lang={code}>{uiStrings(code).languageName}</option>)}
    </select>
    {failed && <span role="alert">{uiStrings(language).languageError}</span>}
  </label>;
}
