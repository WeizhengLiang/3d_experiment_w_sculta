# English and Simplified Chinese

These captures follow a new player from the title through a correct pump-house deduction. The notebook contains five discoveries and testimony from both witnesses. The screenshots use 1280 × 720 and the default text size.

The localization Playwright suite also takes the same route in English and switches from English to Chinese during investigation. It checks text boxes at 1280 × 720 and 1920 × 1080, at text sizes 1 and 2. A delayed transfer keeps the case intro visible, then fails so the retry panel can be checked in both languages. The browser uses French number formatting by default.

```sh
npx playwright test -c tests/e2e/localization/playwright.config.ts
```

## Catalog parity

In an isolated copy, deleting `notebook` from `src/ui/strings.zh-Hans.json` produced this result with `npm test -- tests/unit/i18n/catalogs.test.ts`.

```text
AssertionError: Missing Chinese key: notebook: expected undefined to be defined
Tests  1 failed | 7 passed (8)
```

Restoring the key and running the same command produced the following result.

```text
Test Files  1 passed (1)
Tests  8 passed (8)
```

## Cold transfers

`node tools/budgets/check.mjs` ran the release build in fresh Chromium contexts at 1280 × 720 using WebGL 2, 50 Mbps and identity encoding. Each measurement starts at navigation and ends at the first drawn title or storm frame.

| Game language | Title bytes | Title time | Case 1 bytes | Case 1 time |
| --- | ---: | ---: | ---: | ---: |
| English | 1,593,777 | 0.777 s | 11,997,080 | 4.481 s |
| 简体中文 | 1,595,718 | 0.919 s | 11,999,021 | 4.843 s |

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

Type checking, unit tests, all twelve Playwright stream configurations, release smoke tests and budget tests passed when run separately. The project defines no lint script.

On this restricted macOS runner, `npm run check` stopped in the stability suite (20 passed, 1 failed). The deliberate page-hang test reached the expected 60-second gameplay deadline, then single-process Chromium also reached the 30-second browser shutdown deadline. Running the same fault against the original game produced both deadlines.
