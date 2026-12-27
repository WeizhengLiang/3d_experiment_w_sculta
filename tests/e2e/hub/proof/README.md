# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough of the shipped flow. The test presses Start on the title screen, which opens the salt works. It selects the pump house and then Begin with Enter, steps through the storm, examines the five clues by tabbing through the scene, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. After capturing the restored east rack and fresh salt, the player opens the caravan stop and enters its storm. A separate run starts with both cases solved and serves the case runtime's catalog of case files as HTTP 503. The runtime loads that catalog only when a case opens. Opening the beacon route then fails before the case begins: the hub itself reports that the case could not be opened, the state stays `hub` and no case starts. Both routes stay enabled. A third run covers the other path: the pump house fails after the hub has handed over, and the case intro reports it.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root.

```text
  3 passed (16.5s)
```

The beacon failure run replaced the missing-content run on issue #25, once case 3 had content. It has not run on the development server, because the branch's sandbox cannot open a local port. It passed against a `VITE_TEST_HOOKS=1` release build that Playwright request routing served. Its catalog route matches both the source path (`/src/case/lib/catalog.ts`) and the hashed build chunk (`/assets/catalog-*.js`).

The title overlay renders the hub (`src/ui/overlay.tsx`). The coordinator approved the paths outside the original list on issue #23.
