# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough using the hub fixture. The player selects the pump house with Enter, steps through the storm, finds five clues, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. It then releases the request and captures the restored east rack and fresh salt.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root. The first test uses the production title screen.

```text
  ✘  1 tests/e2e/hub/progression.spec.ts:14:1 › Start lets the player choose a case at the salt works (7.0s)
  ✓  2 tests/e2e/hub/progression.spec.ts:21:1 › hub fixture: solving the pump house changes the works and opens the caravan stop (8.3s)

  1 failed
  1 passed (16.6s)
```

The production Start handler enters the hub and immediately launches the pump house. Issue #23's allowed paths exclude the overlay that owns Start and renders the hub screen. Wiring the Hub component there also requires updating the case and UI tests that expect Start to launch the pump house directly. [Title and hub overlay](../../../../src/ui/overlay.tsx)
