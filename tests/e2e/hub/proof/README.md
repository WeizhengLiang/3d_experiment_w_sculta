# Salt works progression

| Before case 1 | After case 1 |
| --- | --- |
| ![Only the pump house is open.](hub-before.webp) | ![The east rack and fresh salt have appeared. The pump house is solved and the caravan stop is open.](hub-after.webp) |

Both screenshots come from one Chromium WebGL 2 playthrough of the shipped flow. The test presses Start on the title screen, which opens the salt works. It selects the pump house with Enter, steps through the storm, examines the five clues by tabbing through the scene, interviews both witnesses and submits the deduction. On return, the test holds the family-house model request open and checks all three case buttons against the saved result. After capturing the restored east rack and fresh salt, the player opens the caravan stop and enters its storm. A separate run starts with both cases solved and serves the beacon tower's diorama file as HTTP 503. Opening the beacon route reports that the case could not be opened, and Return to salt works leaves the beacon route open. Once the file is served again, the same route enters the beacon storm.

Run `npx playwright test -c tests/e2e/hub/playwright.config.ts --reporter=list` from the project root.

```text
  3 passed (16.5s)
```

The beacon failure run replaced the missing-content run on issue #25, once case 3 had content. It has not run on the development server: that branch's sandbox could not open a local port. It passed against a release build served through Playwright request routing. Its manifest route matches both the source path and the hashed build path.

The title overlay renders the hub (`src/ui/overlay.tsx`). The coordinator approved the paths outside the original list on issue #23.
