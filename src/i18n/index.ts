import english from '../ui/strings.en.json' with { type: 'json' };
import chinese from '../ui/strings.zh-Hans.json' with { type: 'json' };

// Vite discovers locales by filename. Command-line tools also import settings
// and save schemas directly in Node, outside Vite's module graph.
const files = import.meta.env
  ? import.meta.glob<typeof english>('../ui/strings.*.json', { eager: true, import: 'default' })
  : { '../ui/strings.en.json': english, '../ui/strings.zh-Hans.json': chinese };
const catalogs = new Map(Object.entries(files).map(([path, strings]) => [
  path.slice('../ui/strings.'.length, -'.json'.length), strings,
]));
export const languages = [...catalogs.keys()].sort();
export type UIStrings = typeof english;

export function browserLanguage() {
  const preferred = globalThis.navigator?.languages?.[0]?.toLowerCase() ?? '';
  return languages.find(lang => lang !== 'en' && preferred.startsWith(lang.split('-')[0].toLowerCase())) ?? 'en';
}

export function uiStrings(language: string) {
  return catalogs.get(language) ?? english;
}

export function format(pattern: string, values: Record<string, string>) {
  return pattern.replace(/\{(\w+)\}/g, (_, key: string) => values[key]);
}

export function number(value: number, language: string, options?: Intl.NumberFormatOptions) {
  return new Intl.NumberFormat(language, options).format(value);
}

// Release ids are commit prefixes and local ids are local-<base 36 time>. Every language
// shows the same characters, which match the error reports. Outside English they come in
// pairs, so a run of hexadecimal letters never reads as a Latin word.
export function buildLabel(buildId: string, language: string) {
  const ui = uiStrings(language);
  const local = buildId.startsWith('local-');
  const id = local ? buildId.slice('local-'.length) : buildId;
  return format(local ? ui.localBuild : ui.build, { id: language === 'en' ? id : id.match(/.{1,2}/g)?.join(' ') ?? '' });
}
