# The pump house

Case 1 has five recorded clue pieces, two witnesses, six statements and four possible causes. Three contradictions establish the beam's direction of travel, how the cedar broke and whether the roof or the iron plate landed first. Examining the bolt fragment and its seat on the plate unlocks Ivo's account of the two sounds.

**I estimate 11–16 minutes for a first visit once the pieces are selectable.** Allow about a minute to orient and watch the 30-second storm, 5–7 minutes to orbit the wreck and inspect five pieces, 2–3 minutes to question both villagers and 3–5 minutes to compare the notebook entries and build the three links. This estimate awaits a first-time playtest.

## Browser and solver results

Run `npx playwright test -c tests/e2e/case1/playwright.config.ts` from the project root. The tests use the built game in Chromium with WebGL 2. The test hook steps the storm at 60 Hz.

```text
solveCase(pump-house) = []; unique cause = rusted-bolt
  ✓  1 tests/e2e/case1/pump-house.spec.ts:17:1 › five recorded clues give one fair answer (36ms)
  ✘  2 tests/e2e/case1/pump-house.spec.ts:128:3 › a new player solves the pump house from Start (10.2s)
  ✘  3 tests/e2e/case1/pump-house.spec.ts:128:3 › a wrong submission gives feedback, then the player solves the case (10.0s)
  ✓  4 tests/e2e/case1/pump-house.spec.ts:136:1 › a returning player with all five clues can hear both witnesses, retry and solve (18.0s)

    Error: Scene items reached: neighbour, pump-keeper
  2 failed
  2 passed (41.0s)
```

The fresh runs reach investigation after all 1,800 frames. Scene loading registers only clickable top-level manifest models. Picking builds its pointer and keyboard targets from that same list. The five recorded pieces render as children of the breakable pump house. On entering investigation, the picker needs to register the case's five clue object IDs alongside the two villagers. The existing `diorama.object(id)` lookup already resolves each fragment. [Scene registration](../../../../src/scene/system.ts) · [Picking](../../../../src/input/picking.ts)

The returning-player test starts from a save containing five clues and no testimony. Through Continue, it hears all six statements, checks the notebook, builds all three links, submits the saw hypothesis, reads the retry feedback and solves with the rusted bolt.

The schema and solver resolve the case title and introduction in English. The current case-intro screen shows its loading heading while the diorama opens. [Case intro](../../../../src/ui/overlay.tsx)

## Project checks

`npm run check` passed typechecking and 133 unit tests, with one opt-in Blender rebake skipped. It stopped at the two fresh case runs. The remaining stream suites were run individually. Audio, look, physics, scene and storm passed, as did all four `npm run test:smoke` tests and the 11 asset checks. The project has no lint script.

The existing UI suite passed 11 of 12 tests. Its keyboard fixture expects to select Mara. The browser trace shows that its route for `pump-house.json` misses the manifest request ending in `pump-house.json?no-inline`, so the fixture loads the authored diorama and selects the neighbour. [UI fixture](../../../../tests/e2e/ui/panels.spec.ts)

## Screenshots

- The bolt, plate and beam have broken by frame 850. [Storm](storm.webp)
- The settled wreck and both witnesses are visible at frame 1,800. [Investigation](investigate.webp)
- The solved result comes from the saved-notebook run. [Result](result-from-saved-notebook.webp)
