# The caravan stop

**Writer’s estimate for a first visit is 13–18 minutes.** Allow one minute to choose the route and watch the 30-second storm, 5–7 minutes to orbit the cart and stall and inspect five clues, 3–4 minutes to question three villagers and hear seven statements, and 4–6 minutes to compare the notebook entries, build three links and weigh four causes. This estimate awaits a first-time human playtest.

The position of the sand settles Rafi’s claim that the gust tipped his cart onto a fresh drift. Sand crosses the fallen bed and rests in the fold of the collapsed awning. The loose wheel still has a whole rim. All six cargo sacks at the shelter still carry the family seal.

| Storm, frame 275 | Investigation, frame 1,800 | Correct result |
| --- | --- | --- |
| [![The awning falling beside the tipped cart](storm.webp)](storm.webp) | [![Sand on the settled cart and awning](investigate.webp)](investigate.webp) | [![Rafi crosses the cargo off his list of losses](result.webp)](result.webp) |

## Timing

The shipped recording releases the cart bearing at frame 120, the cart frame at 121, and the stall frame and lintel at 135. The test samples meshes drawn by the game camera. From frame 135 to 275, the canopy drops from 2.17 m to 1.25 m and the west lintel from 2.00 m to 1.00 m. At both frames named in the issue, 394 and 480, the canopy is already at 0.89 m. The peak is frame 810 and the two sand deposits arrive at 1,260. [Fracture proof](../../../../assets/fracture/caravan-beacon-proof.md)

## Reproduce

```sh
npm test -- tests/unit/case/caravan.test.ts
npx playwright test -c tests/e2e/case2/playwright.config.ts --reporter=list
```

Both browser runs start with only the pump house solved and enter the caravan stop through its hub marker. The first clicks each clue in the scene. The second collects them by keyboard and submits Rafi’s gust explanation before correcting it. Each verifies the notebook, witness statements, result and newly open beacon route.

```text
solveCase(caravan-stop) = []; unique cause = unloaded-before-storm
Tests  1 passed (1)

✓ the player solves the caravan stop from the hub (6.9s)
✓ the trader’s gust explanation gets a retry before the correct result (5.1s)
2 passed (13.1s)
```

The project typecheck passed. Vitest reported 181 passes and two skips (the optional case 1 rebake and the future beacon manifest). All 60 browser tests across the 11 stream suites passed, as did the four release smoke tests. The asset checks and cold-transfer budgets also passed.
