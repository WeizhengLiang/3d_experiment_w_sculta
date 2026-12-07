import { caseSchema } from '../case/schema';
import type { StormCase } from './storm';

const files = import.meta.glob<unknown>('/content/cases/*.json', { eager: true, import: 'default' });
const weatherSchema = caseSchema.pick({ id: true, storm: true });
let cases: StormCase[] | undefined;

// The foundation scene can enter storm before the content stream ships a case.
const preview: StormCase = { id: 'pump-house', storm: { durationS: 30, strength: 1, windDir: [1, 0, 0] } };

export function caseWeather(id: string) {
  cases ??= Object.values(files).map(file => weatherSchema.parse(file));
  if (cases.length === 0) return !id || id === preview.id ? preview : undefined;
  return id ? cases.find(entry => entry.id === id) : cases.find(entry => entry.id === preview.id) ?? cases[0];
}
