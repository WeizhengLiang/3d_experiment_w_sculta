# Issue 27 loading measurements

Measured the normal release entry with `node tools/budgets/check.mjs` on an Apple M5 Max, using Playwright Chromium 159 with software rendering at 1280 × 720. The server used the project preview's cache policy. The first page opened in an empty browser context. The return visit opened a new page in the same context.

The runner presses Start as soon as it observes the first title frame. Case 1 begins at the first storm frame. Transfer totals include the document, scripts and assets received through each milestone.

Loading budget at 50 Mbps, WebGL 2, identity encoding. Both milestones are cumulative from navigation.

| Visit | Milestone | Transferred | Time | Cold byte cap |
| --- | --- | ---: | ---: | ---: |
| cold | Title | 1064327 B | 0.592 s | 3000000 B |
| cold | Case 1 | 11649934 B | 3.919 s | 12000000 B |
| warm | Title | 357 B | 0.478 s | — |
| warm | Case 1 | 357 B | 3.252 s | — |

PASS — both cold byte budgets met.

The browser fixture verifies the hub requests and displayed byte counts independently. Player-facing activation requires the UI system to call `installLoading(ctx)` and retain its teardown function. The release measurements above cover the current entry point.
