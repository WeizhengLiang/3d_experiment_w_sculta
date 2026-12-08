import type { Case } from '../case/schema';
import { makeCaseText } from './case-text';

const cases = import.meta.glob<Case>('/content/cases/**/*.json', { eager: true, import: 'default' });
const locales = import.meta.glob<Record<string, string>>('/content/strings/en.json', { eager: true, import: 'default' });
export const caseText = makeCaseText(Object.values(cases), locales['/content/strings/en.json'] ?? {});
