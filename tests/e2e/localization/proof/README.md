# English and Simplified Chinese

These captures follow a new player from the title through a correct pump-house deduction. The notebook contains five discoveries and testimony from both witnesses. The screenshots use 1280 × 720 and the default text size.

The localization Playwright suite also takes the same route in English and switches from English to Chinese during investigation. It checks text boxes at 1280 × 720 and 1920 × 1080, at text sizes 1 and 2. It records every live-region announcement, including each object passed during the clue sweep, and fails on any Latin word in Chinese. It checks the case intro in both languages, ready with Begin and while a delayed transfer keeps it loading. That transfer then fails so the retry panel can be checked too. The browser uses French number formatting by default.

Four more tests cover a language chosen while its text is still downloading and Settings is then closed, a new and a continued case that finish loading behind Settings (the new one waits at Begin, and the continued one's storm waits in pause until Settings closes), and menus that fail to download (the HUD keeps the language control and a reload).

```sh
npx playwright test -c tests/e2e/localization/playwright.config.ts
```

## Catalog parity

In an isolated copy, deleting `notebook` from `src/ui/strings.zh-Hans.json` produced this result with `npm test -- tests/unit/i18n/catalogs.test.ts`.

```text
AssertionError: Missing Chinese key: notebook: expected undefined to be defined
Tests  1 failed | 8 passed (9)
```

Content catalogs map each content id directly to a string. Replacing the Chinese `"pump.title"` entry with `{"pump":{"title":"泵房"}}` produced the following result.

```text
Error: content/strings/zh-Hans.json: pump is not a string
Tests  4 failed | 5 passed (9)
```

Restoring both files and running the same command produced the following result.

```text
Test Files  1 passed (1)
Tests  9 passed (9)
```

## Cold transfers

`node tools/budgets/check.mjs` ran the release build in fresh Chromium contexts at 1280 × 720 using WebGL 2, 50 Mbps and identity encoding. Each measurement starts at navigation and ends at the first drawn title or storm frame.

| Game language | Title bytes | Title time | Case 1 bytes | Case 1 time |
| --- | ---: | ---: | ---: | ---: |
| English | 1,593,777 | 0.777 s | 11,997,080 | 4.481 s |
| 简体中文 | 1,595,718 | 0.919 s | 11,999,021 | 4.843 s |

These measurements predate the review fixes. The fixes add 744 bytes to the files that both visits download: 438 in the entry bundle and 306 in the menus. That gives an estimated 11,999,765 bytes for the Chinese case 1 visit, under the 12,000,000-byte cap. The budget check has not been rerun.

The Chinese heading subset of Ma Shan Zheng contains the glyphs requested by the headings and witness names. Its WOFF2 file is 24,476 bytes (24.476 KB). The English visit requested no Chinese font. Chinese body text uses system fonts. [Budget definitions](../../../../docs/bar.md#budgets) · [Font licence](../../../../public/fonts/Ma-Shan-Zheng-OFL.txt) · [Translation glossary](../../../../content/strings/glossary.zh-Hans.md)

## Screenshots

### Title

![盐暴之后 with the start, settings and credits controls](title.png)

### Salt works

![The family salt works with the pump house open for investigation](hub.png)

### Notebook

![Recorded clues and testimony in the case 1 notebook](notebook.png)

### Deduction board

![Chinese witness statements and physical clues on the deduction board](board.png)

### Result

![The correct deduction explains why the keeper bolt failed](result.png)

## Project checks

The project defines no lint script. Browsers launched with the shared options in `tests/e2e/smoke/chromium.ts` default to English, and English-only fixtures choose English explicitly, so the suites no longer depend on the host locale.

After the review fixes, type checking passed. Unit tests passed with the default locale and with `LANG=zh_CN.UTF-8`, except the scene suite wrapper, which needs a local server. The runner for the review fixes did not allow local servers, so `npm run check` and the budget check did not run. The localization, case 1 and case 2 specs passed against a release build served by Playwright request interception. The three new localization tests failed against the build from before the fixes.

Before the review fixes, type checking, unit tests, all twelve Playwright stream configurations, release smoke tests and budget tests passed when run separately. On that restricted macOS runner, `npm run check` stopped in the stability suite (20 passed, 1 failed). The deliberate page-hang test reached the expected 60-second gameplay deadline, then single-process Chromium also reached the 30-second browser shutdown deadline. Running the same fault against the original game produced both deadlines.
