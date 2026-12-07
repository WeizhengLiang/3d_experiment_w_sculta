import { authoredCaseSchema } from './data';

const files = import.meta.glob<unknown>('/content/cases/**/*.json', { eager: true, import: 'default' });
const cases = Object.values(files).map(raw => authoredCaseSchema.parse(raw));

export function loadCase(id: string) {
  const matches = cases.filter(data => data.id === id);
  if (!matches.length) throw new Error(`Unknown case "${id}".`);
  if (matches.length > 1) throw new Error(`Duplicate case id "${id}".`);
  return matches[0];
}
