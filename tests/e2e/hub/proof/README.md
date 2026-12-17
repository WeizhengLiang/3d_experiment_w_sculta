# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough of the shipped flow. The test presses Start on the title screen, which opens the salt works. It selects the pump house with Enter, steps through the storm, examines the five clues by tabbing through the scene, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. After capturing the restored east rack and fresh salt, the player opens the caravan stop and enters its storm. A separate run starts with both cases solved and checks that the beacon route reports its missing case while the hub stays open.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root.

```text
  3 passed (16.5s)
```

The title overlay renders the hub (`src/ui/overlay.tsx`). The coordinator approved the paths outside the original list on issue #23.
