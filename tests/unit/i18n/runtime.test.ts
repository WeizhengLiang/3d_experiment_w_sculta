import { expect, it } from 'vitest';
import { buildLabel } from '../../../src/i18n';
import { chooseLanguage, contentStrings } from '../../../src/i18n/content';

it('shows the canonical build id in every language, in pairs where Latin words are not allowed', () => {
  expect(buildLabel('53349b9c2bf2', 'en')).toBe('build 53349b9c2bf2');
  expect(buildLabel('local-mj9a0x1k', 'en')).toBe('build local-mj9a0x1k');
  expect(buildLabel('53349b9c2bf2', 'zh-Hans')).toBe('版本 53 34 9b 9c 2b f2');
  expect(buildLabel('local-mj9a0x1k', 'zh-Hans')).toBe('本地版本 mj 9a 0x 1k');
  // A commit made of letters still reads back as the same identifier.
  const letters = buildLabel('abcdefabcdef', 'zh-Hans');
  expect(letters).not.toMatch(/[A-Za-z]{3,}/);
  expect(letters.slice('版本 '.length).replaceAll(' ', '')).toBe('abcdefabcdef');
});

it('commits a language choice once its text has loaded, with no control left to receive it', async () => {
  const committed: string[] = [];
  await expect(chooseLanguage('zh-Hans', language => committed.push(language))).resolves.toBe(true);
  expect(committed).toEqual(['zh-Hans']);
  expect(contentStrings('zh-Hans')['pump.title']).toBe('泵房');
});

it('commits only the latest of overlapping choices and reports only its failure', async () => {
  const committed: string[] = [];
  const commit = (language: string) => committed.push(language);
  const superseded = chooseLanguage('fr', commit);
  const latest = chooseLanguage('en', commit);
  await expect(superseded).resolves.toBe(false);
  await expect(latest).resolves.toBe(true);
  expect(committed).toEqual(['en']);
  await expect(chooseLanguage('fr', commit)).rejects.toThrow();
  expect(committed).toEqual(['en']);
});
