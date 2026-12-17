import { format, number, uiStrings } from '../../i18n';

export function byteCount(language: string, loaded: number, total?: number) {
  const ui = uiStrings(language);
  return total === undefined
    ? format(ui.bytes, { count: number(loaded, language) })
    : format(ui.byteRange, { loaded: number(loaded, language), total: number(total, language) });
}
