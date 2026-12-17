import type { Case } from '../case/schema';
import { uiStrings } from '../i18n';
import { contentStrings } from '../i18n/content';
import { makeCaseText } from './case-text';

const cases = Object.values(import.meta.glob<Case>('/content/cases/**/*.json', { eager: true, import: 'default' }));

export function caseText(id: string, language: string) {
  return makeCaseText(cases, contentStrings(language), uiStrings(language))(id);
}
