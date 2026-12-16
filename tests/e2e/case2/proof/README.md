# The caravan stop

**Writer’s estimate for a first visit is 13–18 minutes.** Allow one minute to choose the route and watch the 30-second storm, 5–7 minutes to orbit the cart and stall and inspect five clues, 3–4 minutes to question three villagers and hear seven statements, and 4–6 minutes to compare the notebook entries, build three links and weigh four causes. This estimate awaits a first-time human playtest.

Rafi says the gust tipped his cart onto a fresh drift. Sand crosses the fallen bed and rests in the fold of the awning. Both were already down when the sand arrived. The loose wheel still has a whole rim, and the six cargo sacks at the shelter still carry the family seal.

| Storm, frame 549 | Investigation, frame 1,800 | Correct result |
| --- | --- | --- |
| [![The canopy falling beside the tipped cart](storm.webp)](storm.webp) | [![Sand on the fallen cart and canopy](investigate.webp)](investigate.webp) | [![Rafi crosses the cargo off his list of losses](result.webp)](result.webp) |

## Storm timing

The case borrows 274 still frames immediately before the sand deposit and plays them at the start of the storm. In the track URL, `#openingHold=986-1260` identifies source frames 986 through 1,259. Case preparation checks that every visible piece holds its pose throughout that interval and that it contains no break or impact. The fall plays at the recorded speed, with its impacts on the corresponding frames. [Fracture recording](../../../../assets/fracture/caravan-beacon-proof.md)

| Event | Storm frame |
| --- | ---: |
| Cart bearing releases | 394 |
| Cart frame breaks | 395 |
| Stall frame and lintel break | 409 |
| Canopy has settled | 618 |
| Storm reaches peak intensity | 810 |
| Sand deposits release above the wreck | 1,260 |

The frame-window test samples the canopy and west lintel each time the game camera draws them between frames 394 and 480. The pointer playthrough also checks that the rigs are intact at 393, the loose wheel hits at 401, all three falling pieces drop more than half a metre between 409 and 549, and the peak finds them at their settled heights.

## Reproduce

```sh
npm test -- tests/unit/case/caravan.test.ts tests/unit/case/caravan-clues.test.ts
npx playwright test -c tests/e2e/case2/playwright.config.ts --reporter=list
```

Both playthroughs start in the hub with the pump house solved. The first collects the five clues by pointer. The second collects them by keyboard, submits Rafi’s gust explanation, reads the retry feedback and corrects the deduction. Both check the notebook, witness statements, result and newly open beacon route.

The captures and the output below come from the final build of this branch. In that build, the wheel and the two sand layers are clickable fracture pieces of the shipped models, not staged stand-ins.

```text
solveCase(caravan-stop) = []; unique cause = unloaded-before-storm
Tests  5 passed (5)

stall-canopy vertical travel during frames 394–480: 0.036 m
stall-lintel-west vertical travel during frames 394–480: 0.025 m
✓ the stall pieces move in view between storm frames 394 and 480 (issue #24)
✓ the player solves the caravan stop from the hub
✓ the trader’s gust explanation gets a retry before the correct result
3 passed
```

The checks that `npm run check` runs passed locally. TypeScript passed, and Vitest reported 190 passes and two skips. The 11 Playwright stream suites reported 66 passes and four skips, and all four smoke tests passed. The two Vitest skips cover the optional pump-house rebake and the pending beacon film. The four stream skips are the WebGPU tiers of the look suite, which the local browser does not offer.
