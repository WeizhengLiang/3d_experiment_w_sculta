import { useEffect, useRef, useState } from 'preact/hooks';
import { chooseLanguage } from '../i18n/content';
import { languages, uiStrings } from '../i18n';

// `change` must apply the language to the current settings when it runs. The
// choice can complete after this control has closed.
export function LanguageControl({ language, change }: { language: string; change: (language: string) => void }) {
  const [failed, setFailed] = useState(false);
  const open = useRef(true);
  useEffect(() => () => { open.current = false; }, []);
  async function select(value: string) {
    setFailed(false);
    try {
      await chooseLanguage(value, change);
    } catch {
      if (open.current) setFailed(true);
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
