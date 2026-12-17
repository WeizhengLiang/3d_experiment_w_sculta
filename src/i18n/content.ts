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
