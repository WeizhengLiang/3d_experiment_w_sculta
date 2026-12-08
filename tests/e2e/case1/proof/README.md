# The pump house

**Writer’s estimate for a first visit is 11–16 minutes.** Allow one minute to get oriented and watch the 30-second storm, 5–7 minutes to orbit the wreck and inspect five pieces, 2–3 minutes to hear six statements from Ivo and Nell, and 3–5 minutes to compare the notebook entries and build three links. A first-time playtest would verify the estimate.

The beam’s landing tests Nell’s account of a westward push. Its torn ends test her claim about a saw. Salt over the iron plate and under the roof sheet tests Ivo’s recollection of which landed first. Examining the bolt fragment and its seat unlocks his testimony about the two sounds. Of the four proposed causes, only the rusted keeper bolt fits the evidence.

## Playwright and solver

Run `npx playwright test -c tests/e2e/case1/playwright.config.ts --reporter=list` from the project root. The Chromium runs use the built game on WebGL 2. The fresh runs use Start and step 1,800 game frames. One collects the five fragments with the pointer. The other uses the keyboard, submits the saw hypothesis, reads Ivo’s feedback and corrects the cause. Both check all six statements, the notebook, the three contradictions and the solved result.

```text
solveCase(pump-house) = []; unique cause = rusted-bolt
  ✓  1 tests/e2e/case1/pump-house.spec.ts:18:1 › five recorded clues give one fair answer (105ms)
  ✓  2 tests/e2e/case1/pump-house.spec.ts:152:3 › a new player solves the pump house from Start (19.3s)
  ✓  3 tests/e2e/case1/pump-house.spec.ts:152:3 › a wrong submission gives feedback, then the player solves the case (25.5s)
  ✓  4 tests/e2e/case1/pump-house.spec.ts:161:1 › a returning player with all five clues can hear both witnesses, retry and solve (26.4s)

  4 passed (1.2m)
```

A separate fresh run delayed the collapse-track request by 18 seconds. It also solved from Start. The three screenshots below come from the undelayed pointer run.

- [Storm at frame 850](storm.webp)
- [Investigation at frame 1,800](investigate.webp)
- [Solved result](result.webp)

## Recorded clue models

The picker registers top-level manifest models. Each clue has a model with its recorded piece ID. Its glTF descriptor reads the positions, normals and triangle indices for that fragment from the shipped pump-house fracture GLB. The manifest assigns wood to the beam pieces and metal to the fastener and plate. The models start outside the camera’s range. At the break tick, replay attaches each model and moves it through the recorded poses. A click on the settled mesh therefore identifies the same fragment the player saw fall.

After a fracture rebake, run `node content/dioramas/build-pump-clues.mjs` to print the five model entries for the manifest. The case test compares them with the current entries. [Generator](../../../../content/dioramas/build-pump-clues.mjs) · [Diorama](../../../../content/dioramas/pump-house.json)

The case title and introduction resolve in the English catalog. The current intro screen displays a loading heading while the diorama opens. [Case intro](../../../../src/ui/overlay.tsx)

## Project checks

The local CI-style run of `npm run check` passed typechecking, 133 unit tests, and the audio, case 1, look, physics, scene and storm suites. The optional Blender rebake was skipped. An earlier run saw a Vite HTTP 504 during dependency optimization in the look suite. All six look tests passed on the repeat.

The remaining failure is the UI keyboard fixture. It expects a witness named Mara, but its route matches `pump-house.json` exactly. Vite serves the authored manifest at `pump-house.json?no-inline`, and the first selected model is the neighbour. The fixture needs to match the manifest request with that query string. The other 11 UI tests passed. [UI fixture](../../../../tests/e2e/ui/panels.spec.ts)

All four `npm run test:smoke` checks, `npm run test:release` and the 11 asset checks passed separately. The project defines no lint script.
