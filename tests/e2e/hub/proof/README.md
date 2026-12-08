# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough using the hub fixture. The player selects the pump house with Enter, steps through the storm, finds five clues, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. It then releases the request and captures the restored east rack and fresh salt.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root. Both tests share the steps for case selection, deduction and the return trip. The first clicks Start on the production title screen. The second mounts the hub fixture and enters the hub with the test hook.

```text
  ✘  1 tests/e2e/hub/progression.spec.ts:21:1 › Start opens the salt works, where solving case 1 unlocks case 2 (7.5s)
  ✓  2 tests/e2e/hub/progression.spec.ts:27:1 › hub fixture: solving the pump house changes the works and opens the caravan stop (10.3s)

  1 failed
  1 passed (19.3s)
```

The production test stopped at the first case marker. Playwright reported the `storm` state with the Pause button already visible. The title overlay enters the hub and immediately launches the pump house. Wiring Hub into that overlay and updating the two suites that expect Start to launch case 1 requires expanding issue #23's allowed paths. [Title and hub overlay](../../../../src/ui/overlay.tsx) · [Case 1 tests](../../case1/pump-house.spec.ts) · [UI tests](../../ui/panels.spec.ts)
