# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough of the shipped flow. The test presses Start on the title screen, which opens the salt works. It selects the pump house with Enter, steps through the storm, examines the five clues by tabbing through the scene, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. It then releases the request and captures the restored east rack and fresh salt. Finally it opens the caravan stop, which has no content yet, and checks that the hub reports the failure and stays open.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root.

```text
  ✓  1 tests/e2e/hub/progression.spec.ts:21:1 › Start opens the salt works, where solving case 1 unlocks case 2 (7.3s)

  1 passed (8.2s)
```

The title overlay renders the hub (`src/ui/overlay.tsx`). The coordinator approved the paths outside the original list on issue #23.
