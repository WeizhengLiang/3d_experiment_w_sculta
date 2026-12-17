const load = import.meta.glob<Record<string, string>>('../../content/strings/*.json', { import: 'default' });
const catalogs = new Map<string, Record<string, string>>();

export async function prepareContent(language: string) {
  if (!catalogs.has(language)) {
    catalogs.set(language, await load[`../../content/strings/${language}.json`]());
  }
}

export function contentStrings(language: string) {
  const catalog = catalogs.get(language);
  if (!catalog) throw new Error(`Content strings for ${language} have not loaded`);
  return catalog;
}

// A pending choice belongs to the game, not to the control that made it, so
// closing Settings while the text downloads still applies the language.
let latestChoice = 0;

/** Resolves true once `commit` ran, or false when a later choice superseded this one. */
export async function chooseLanguage(language: string, commit: (language: string) => void) {
  const choice = ++latestChoice;
  try {
    await prepareContent(language);
  } catch (error) {
    if (choice === latestChoice) throw error;
  }
  if (choice !== latestChoice) return false;
  commit(language);
  return true;
}
