import { readFileSync, statSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

function json(path: string): unknown {
  return JSON.parse(readFileSync(path, 'utf8'));
}

// Paths keep their segments apart: the literal key "pump.title" and the nested
// path pump › title are different lookups at runtime.
function leaves(value: unknown, path: string[] = [], stringsOnly = true): [string[], string][] {
  if (typeof value === 'string') return [[path, value]];
  if (!value || typeof value !== 'object') {
    if (stringsOnly) throw new Error('Expected strings at ' + path.join(' › '));
    return [];
  }
  return Object.entries(value).flatMap(([key, child]) => leaves(child, [...path, key], stringsOnly));
}

// Content text is looked up by id, so its catalogs map each id straight to a string.
function contentCatalog(value: unknown, name: string): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(name + ' is not an object');
  for (const [id, text] of Object.entries(value)) {
    if (typeof text !== 'string') throw new Error(name + ': ' + id + ' is not a string');
  }
  return value as Record<string, string>;
}

function checkPair(en: unknown, zh: unknown) {
  const paths = (catalog: unknown) => new Map(leaves(catalog).map(([path, text]) => [JSON.stringify(path), { path, text }]));
  const source = paths(en);
  const translation = paths(zh);
  for (const [key, { path, text: original }] of source) {
    const name = path.join(' › ');
    const value = translation.get(key)?.text;
    expect(value, 'Missing Chinese key: ' + name).toBeDefined();
    expect(value?.trim(), 'Empty Chinese key: ' + name).toBeTruthy();
    expect(value, name).not.toBe(original);
    const slots = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort();
    expect(slots(value!), 'Placeholders: ' + name).toEqual(slots(original));
  }
  expect([...translation.keys()].sort()).toEqual([...source.keys()].sort());
}

const content = (language: string) =>
  contentCatalog(json('content/strings/' + language + '.json'), 'content/strings/' + language + '.json');

it('has complete, distinct translations and matching placeholders in src/ui/strings.LOCALE.json', () => {
  checkPair(json('src/ui/strings.en.json'), json('src/ui/strings.zh-Hans.json'));
});

it('has complete, distinct translations and matching placeholders in the flat content/strings/LOCALE.json', () => {
  checkPair(content('en'), content('zh-Hans'));
});

it('rejects a planted missing translation', () => {
  expect(() => checkPair({ notebook: 'Notebook' }, {})).toThrow('Missing Chinese key: notebook');
});

it('rejects a planted nested path in place of a literal id', () => {
  expect(() => checkPair({ 'pump.title': 'The pump house' }, { pump: { title: '泵房' } }))
    .toThrow('Missing Chinese key: pump.title');
  expect(() => contentCatalog({ pump: { title: '泵房' } }, 'planted')).toThrow('planted: pump is not a string');
});

it('resolves every authored name, title, intro, clue, statement and clickable fragment', () => {
  const catalogs = ['en', 'zh-Hans'].map(content);
  for (const folder of ['content/cases', 'content/dioramas']) {
    for (const file of readdirSync(folder, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.json'))) {
      for (const [path, id] of leaves(json(join(folder, file)), [], false)) {
        const field = path.at(-1)!;
        if (['nameId', 'titleId', 'textId'].includes(field) || (path.length === 1 && ['title', 'introTextId'].includes(field)) ||
          path.slice(1, -1).includes('clickablePieces')) {
          for (const catalog of catalogs) expect(Object.hasOwn(catalog, id) && catalog[id].trim(), file + ': ' + id).toBeTruthy();
        }
      }
    }
  }
});

it('uses the glossary names for the witnesses in both cases', () => {
  const glossary = readFileSync('content/strings/glossary.zh-Hans.md', 'utf8');
  const zh = content('zh-Hans');
  for (const [key, name] of Object.entries(content('en'))) {
    if (key.endsWith('.name')) expect(glossary).toMatch(new RegExp(name + '[^\n]*' + zh[key]));
  }
});

it('ships the licensed Chinese heading subset within 500 KB', () => {
  const path = 'public/fonts/ma-shan-zheng-zh-Hans.woff2';
  expect(readFileSync(path).toString('ascii', 0, 4)).toBe('wOF2');
  expect(statSync(path).size).toBeLessThanOrEqual(500_000);
  expect(readFileSync('public/fonts/Ma-Shan-Zheng-OFL.txt', 'utf8')).toContain('SIL OPEN FONT LICENSE');
});

it('formats byte counts with the selected language and its translated units', async () => {
  const { byteCount } = await import('../../../src/ui/loading/format');
  expect(byteCount('en', 12345)).toBe('12,345 bytes');
  expect(byteCount('zh-Hans', 12345, 98765)).toBe('已载入 12,345 字节，共 98,765 字节');
});

it('retains the observations that distinguish the two solutions from witness guesses', () => {
  const text = new Map(Object.entries(content('zh-Hans')));
  const observations: Record<string, RegExp[]> = {
    'pump.clue.drift.text': [/尘土.*向东/, /西柱/, /柱脚往东/],
    'pump.clue.splinters.text': [/两头/, /雪松/, /平整的断面/, /深浅不一/, /折断/],
    'pump.clue.salt.text': [/东柱/, /盐.*铁板边缘上/, /铁皮的边缘.*压在盐上/, /屋面.*后来/],
    'pump.clue.seat.text': [/六条/, /接头还连在一起时.*卤水.*栓头底下/],
    'pump.clue.core.text': [/六角栓头/, /几乎.*中心/, /针尖.*实铁/],
    'pump.keeper.roof': [/屋面比.*铁板先/],
    'pump.neighbour.west': [/梁端往西/],
    'pump.neighbour.saw': [/盐暴来之前.*锯断/],
    'caravan.clue.bed.text': [/细沙/, /在倾斜的木板上/, /下面就是光木板/],
    'caravan.clue.canopy.text': [/落地.*褶/, /沙粒.*褶堆/],
    'caravan.clue.wheel.text': [/靠路/, /铁箍.*完整/, /每根辐条.*木轮缘/, /轮毂/],
    'caravan.clue.seals.text': [/泥封/, /菱形/, /六个袋口都扎得紧/],
    'caravan.clue.grit.text': [/细沙/, /车板和篷布/, /盐粒.*溶/],
    'caravan.trader.front': [/沙浪.*车还.*立着/, /后来.*猛风/],
    'caravan.neighbour.rim': [/木轮缘横着裂断/],
    'caravan.porter.sacks': [/四袋/, /最后两袋/, /破了/],
  };
  for (const [key, facts] of Object.entries(observations)) {
    for (const fact of facts) expect(text.get(key), key).toMatch(fact);
  }
});
