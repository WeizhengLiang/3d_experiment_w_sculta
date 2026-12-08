# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from the same Chromium WebGL 2 playthrough. The fixture mounts the hub at the game's `hub` state. The player selects the pump marker with Enter, steps through the storm, finds five clues, interviews the witnesses and submits the deduction. Returning to the works loads the saved progress.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root. The production Start check runs without the fixture.

```text
  ✘  1 tests/e2e/hub/progression.spec.ts:12:1 › Start lets the player choose a case at the salt works (7.2s)
  ✓  2 tests/e2e/hub/progression.spec.ts:19:1 › hub fixture: solving the pump house changes the works and opens the caravan stop (7.7s)

  1 failed
  1 passed (16.3s)
```

The production Start handler enters the hub and immediately launches the pump house. The overlay needs to stop Start at the hub, render the Hub component there and pass the selected case ID to the runtime. That integration belongs to a file outside issue #23's allowed paths. [Title and hub overlay](../../../../src/ui/overlay.tsx)
