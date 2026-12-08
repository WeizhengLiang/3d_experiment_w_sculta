# Issue 27 loading proof

**Release status at `707797f` with these changes.** Both cold byte budgets pass. Done checks 1 and 2 remain blocked on player-facing integration.

## Release measurements

`node tools/budgets/check.mjs` built the normal release entry and measured its first title and storm draws. Playwright pressed Start at the title. The cold page used an empty Chromium context. The warm page opened in the same context after the cold page closed. These are baseline timings with the loading component inactive.

Chromium 159 ran software WebGL 2 at 1280 × 720 on an Apple M5 Max. The server used identity encoding, `public, max-age=31536000, immutable` for assets and `no-cache` for the entry document. The budget runner and loading tests share [the preview configuration](../../../tools/budgets/preview.mjs).

Loading budget at 50 Mbps, WebGL 2, identity encoding. Both milestones are cumulative from navigation.

| Visit | Milestone | Transferred | Time | Cold byte cap |
| --- | --- | ---: | ---: | ---: |
| cold | Title | 1086792 B | 0.616 s | 3000000 B |
| cold | Case 1 | 11649934 B | 4.205 s | 12000000 B |
| warm | Title | 357 B | 0.508 s | — |
| warm | Case 1 | 357 B | 3.467 s | — |

PASS — both cold byte budgets met.

## Loading and cache evidence

`npx playwright test -c tests/e2e/loading/playwright.config.ts` ran six tests. Five passed. The release hub test failed.

- The component's byte count matched the built case modules, manifest, GLBs and collapse track. Holding Rapier open kept the indicator below completion through a storm draw. Releasing Rapier and drawing again allowed 100%.
- After the component warmed the cache in a fixture document, Playwright navigated to the normal release on the same origin. The real scene and collapse loaders read all 17 case data files. Each foreground fetch reported a nonempty body and zero transfer bytes.
- The independent release test used Continue with an unsolved case and a save at the hub. The hub requested none of the 17 data files. The test remains a failing CI check until player-facing preloading works.

## Dependencies for closing #27

1. **UI stream.** Mount `installLoading(ctx)` in `src/ui/system.ts` during UI initialization. Retain its teardown and call it during disposal. The release test enters the hub, waits for the case files, opens the case and checks the real loaders' cache reads. Rerun that test and the budget command after wiring, then replace the baseline above with feature-enabled measurements.
2. **Foundation stream.** Render the title indicator in `index.html` before the entry script downloads. Supply the title dependency sizes from the release build and complete the indicator on the first title draw. The component currently reports title preparation after renderer initialization. Title download progress remains outside #27's allowed paths.

Both handoffs follow the project's [path ownership](../../../docs/architecture.md#path-ownership).
