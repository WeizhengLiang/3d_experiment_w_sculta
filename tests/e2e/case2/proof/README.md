# The caravan stop

**Writer’s estimate for a first visit is 13–18 minutes.** Allow one minute to choose the route and watch the 30-second storm, 5–7 minutes to orbit the cart and stall and inspect five clues, 3–4 minutes to question three villagers and hear seven statements, and 4–6 minutes to compare the notebook entries, build three links and weigh four causes. This estimate awaits a first-time human playtest.

The position of the sand settles Rafi’s claim that the gust tipped his cart onto a fresh drift. Sand crosses the fallen bed and rests in the fold of the collapsed awning. The loose wheel still has a whole rim. All six cargo sacks at the shelter still carry the family seal.

| Storm, frame 275 | Investigation, frame 1,800 | Correct result |
| --- | --- | --- |
| [![The awning falling beside the tipped cart](storm.webp)](storm.webp) | [![Sand on the settled cart and awning](investigate.webp)](investigate.webp) | [![Rafi crosses the cargo off his list of losses](result.webp)](result.webp) |

## Open timing decision for issue #24

**Check 6 is open.** Issue #24 requires visible stall motion between storm frames 394 and 480. All 12 stall pieces have identical recorded positions and rotations throughout those 87 frames. The coordinator can accept the shipped timing or retain 394–480 for a separate rebake. The track and bake inputs are outside this issue’s allowed paths.

The shipped recording releases the cart bearing at frame 120, the cart frame at 121, and the stall frame and lintel at 135. Playwright samples meshes drawn by the game camera. Between frames 135 and 275, the bed drops 0.54 m, the canopy 0.93 m and the west lintel 1.00 m. The canopy settles by frame 344. The test compares the three pieces’ heights at 344 with their heights at the peak, frame 810. The two sand deposits arrive at 1,260. [Fracture proof](../../../../assets/fracture/caravan-beacon-proof.md)

A separate Playwright test checks the original window on every frame. The rendered canopy and west lintel each travelled 0 m vertically. To run just this requirement, use `npx playwright test -c tests/e2e/case2/playwright.config.ts --grep 'issue #24'`.

## Reproduce

```sh
npm test -- tests/unit/case/caravan.test.ts tests/unit/case/caravan-clues.test.ts
npx playwright test -c tests/e2e/case2/playwright.config.ts --reporter=list
```

The three mesh checks rebuild the inline glTF descriptions from the shipped cart and sand GLBs. In a temporary copy, shifting the first buffer view of each clue by four bytes made all three checks fail.

Both playthroughs start with only the pump house solved and enter the caravan stop through its hub marker. The first clicks each clue in the scene. The second collects them by keyboard and submits Rafi’s gust explanation before correcting it. Each verifies the notebook, witness statements, result and newly open beacon route.

```text
solveCase(caravan-stop) = []; unique cause = unloaded-before-storm
Tests  4 passed (4)

✘ the stall pieces move in view between storm frames 394 and 480 (issue #24)
  stall-canopy vertical travel in metres: expected > 0.01, received 0
  stall-lintel-west vertical travel in metres: expected > 0.01, received 0
✓ the player solves the caravan stop from the hub (8.0s)
✓ the trader’s gust explanation gets a retry before the correct result (5.8s)
1 failed, 2 passed (25.7s)
```

The project typecheck passed. Vitest reported 184 passes and two skips (the optional case 1 rebake and the future beacon manifest). Across the 11 Playwright stream suites, 60 tests passed and the issue #24 motion check failed. All four smoke tests, the asset checks and the cold-transfer budgets passed.
