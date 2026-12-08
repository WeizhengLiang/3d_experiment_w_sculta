# Issue 27 loading proof

The following run used the production build with test hooks disabled. Playwright opened the title, pressed Start, and selected The pump house in the hub. Each milestone was recorded immediately after the renderer submitted the ready screen's frame, including the lens pass.

## Budget check

`node tools/budgets/check.mjs` ran Chromium headless with software WebGL 2 at 1280 × 720 on an Apple M5 Max. The browser had a fresh context for the cold visit. It closed the page and opened a new one in the same context for the warm visit. The preview served identity-encoded responses with HTTP caching enabled.

Loading budget at 50 Mbps, WebGL 2, identity encoding. Both milestones are cumulative from navigation.

| Visit | Milestone | Transferred | Time | Cold byte cap |
| --- | --- | ---: | ---: | ---: |
| cold | Title | 1565597 B | 0.723 s | 3000000 B |
| cold | Case 1 | 11980017 B | 4.260 s | 12000000 B |
| warm | Title | 357 B | 0.438 s | — |
| warm | Case 1 | 357 B | 2.880 s | — |

PASS — both cold byte budgets met.

CI reads the caps from [the project budgets](../../../docs/bar.md#budgets), fails if either cold byte count exceeds its cap, and writes the measured table to the job summary.

## Loading and cache checks

- Holding a title model open leaves the shipped loading indicator visible with a real byte count. The first live title draw completes it.
- Entering the release hub warms the case manifest, models, breakable pieces, collapse track and case modules. When the player opens case 1, the scene and collapse loaders read all 17 data files from the HTTP cache with zero additional transfer bytes.
- The loading fixture holds individual downloads and controls when a frame is drawn. It checks the displayed byte count, a retry after a failed preload, and completion only after both the downloads and the storm draw.
