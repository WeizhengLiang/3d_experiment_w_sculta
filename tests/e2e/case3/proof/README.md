# The beacon tower and the ending

**Writer’s estimate for a first visit is 15–20 minutes, plus 1–2 minutes for the ending.** This estimate awaits a first-time human playtest.

The intro asks the player to watch the four guy ropes. The southwest guy ends in one flat face, while the other three end in torn strands of uneven length. This is the snapped-against-cut rule. Each earlier case also leaves one clue in this diorama:

- **The pump house.** Ivo has brought the rusted keeper bolt from the pump house. He files the southwest stake ring, which is sound iron, so Rafi’s claim that the ring rusted through fails.
- **The caravan stop.** The cart is the one from case 2, and the player’s notebook still has the page: sand lay over the tipped boards, with bare wood underneath. So the cart fell before the storm front arrived. This disproves Rafi’s written claim that it was still standing then. The clue has the same id as in case 2, `bed-drift`, and case 2 cannot be solved without it.

The cart also carries new evidence. Rafi’s old axle ends in two flat cut faces, as `cart-bearing` does in the case 2 recording. This rules out bad luck, but it says nothing about when the cart fell, so it cannot stand in for the sand.

The answer is that Rafi cut the rope so the storm would take the blame and the guild would pay. It needs the cut rope, the sand over the fallen cart, the old axle, the early claims and the lamp lying downwind.

The keeper is ruled out by Ira’s hook knife. The accusation names that knife, the only blade kept at the tower. A salt crust that takes weeks to grow seals it into its sheath, and tonight’s dust lies over the crust unbroken. All four ropes stood whole when the storm began. The knife was therefore not used tonight, before or after the first dust.

The board accepts the answer only after the player has found seven of the eight clues. Three are linked directly: the cut rope, the bolt and the sand. The other four unlock two of the linked statements. Rafi speaks about his claim only after the player has found the axle and the claims. Ira blames the gale only after the player has found the knife and the lamp. The eighth clue, the torn northwest rope, shows what a gale leaves, and the answer does not need it. A unit test checks this rule for all three cases. Runtime tests submit the right answer for case 3 as the clues come in, and it passes only with all seven. With every clue except the sand it fails, and it also fails with the axle linked in the sand’s place.

| Storm, frame 1,065 | Investigation, frame 1,800 | Correct result |
| --- | --- | --- |
| [![The beacon tower falling east, with the southwest guy cut](storm.webp)](storm.webp) | [![The tower wreck east of the footings, with the hut, notice, cart, barrow and four villagers](investigate.webp)](investigate.webp) | [![The case result and the Continue button that leads into the ending](result.webp)](result.webp) |

| Ending: the pump house | Ending: the caravan stop | Ending: the beacon tower |
| --- | --- | --- |
| [![The pump house replay with its true cause](ending-pump-house.webp)](ending-pump-house.webp) | [![The caravan stop replay with its true cause](ending-caravan-stop.webp)](ending-caravan-stop.webp) | [![The beacon tower replay with its true cause, and the cut southwest rope end in view](ending-beacon-tower.webp)](ending-beacon-tower.webp) |

| Ending, largest text | Credits | 尾声：信标塔 | 制作人员 |
| --- | --- | --- | --- |
| [![The beacon replay at text size 200%, with the cut rope end still in view](ending-beacon-tower-large.webp)](ending-beacon-tower-large.webp) | [![The closing line and credits over the salt works](credits.webp)](credits.webp) | [![The beacon replay in Chinese](ending-zh.webp)](ending-zh.webp) | [![The credits in Chinese](credits-zh.webp)](credits-zh.webp) |

| Ending, 900 × 900 | Ending, 900 × 900, largest text | Ending, 390 × 844 |
| --- | --- | --- |
| [![The settled tower, whole, above a caption band in a square window](ending-square.webp)](ending-square.webp) | [![The same view with the text at 200%, which scrolls inside the band](ending-square-large.webp)](ending-square-large.webp) | [![The settled tower above the caption in a tall phone window](ending-tall.webp)](ending-tall.webp) |

The scenery stands apart. A unit test places each model's GLB geometry as the scene loader does, then measures the gap between every pair of triangles from different models. No two models come within 20 cm. The closest pair is Ivo and his barrow, at 0.24 m. The cart's shafts point east, between Rafi and the barrow. The notice board stands clear of the hut's eaves.

The Chinese case result is in [result-zh.webp](result-zh.webp).

## Storm timing

| Event | Storm frame |
| --- | ---: |
| Southwest guy is cut, while the storm is still building | 760 |
| Unbraced tower frame snaps | 795 |
| The other three guys tear out | 821 |
| Tower goes over, down the wind | 1,005–1,125 |
| Everything has settled | 1,366 |

The playthrough checks each break on its own frame, and its kind (`cut` or `snap`), against the recording.

## Ending

The ending replays each case’s recording in its own diorama, in hub order, under dusk light, with the true cause and a closing note. The player moves on with Next, and the last button rolls the credits.

The caption sits in a column on the left. Through each diorama’s camera, no recorded piece of any of the three collapses reaches left of 50vw − 48vh, and in a 16:9 window the column stops short of that line. At any text size the column stays the same width. Its text scrolls inside it, and Next and Settings stay at the bottom. The keyboard can reach and scroll the text, and each card starts at its title.

A narrower window has no such free column, and at 900 × 900 the fallen lamp would also lie off screen. `src/ui/ending/framing.ts` therefore measures how far the recorded pieces reach and draws the whole collapse in the space that the caption leaves. In a square or tall window the caption becomes a band under the picture. A 16:9 window keeps the diorama’s own view. A unit test projects every recorded sample of all three replays in nine window sizes, from 390 × 844 to 1920 × 1080: each stays inside the window’s sides and clear of the caption. A browser test checks the clue pieces at 1024 × 768, 900 × 900, 768 × 1024 and 390 × 844, at text sizes 100% and 200%.

 The playthrough finds the camera that drew the last frame and projects each replayed clue piece through it. It then checks that every piece lies on screen and clear of the caption when its replay ends. It also checks the cut southwest rope end at text sizes 100% and 200% during the replay.

Settings in the ending holds the replay in `pause`, the only state in which collapse playback stops. The playthrough opens Settings just after the cut and steps 300 frames: no break or impact fires, and the frame snaps only after Settings closes. The save still records `ending`, so a game closed behind Settings continues at the ending. Next does not settle an unfinished replay: the next card’s `prepare` and the move to the credits clear it. The Chinese run leaves the pump house before its first break, and no break or impact fires.

Each of these checks fails on the previous version. A bottom caption covers `mainBeam-01` at text size 100%. Settings leaves the state at `ending`. Settling the replay on Next fires 182 breaks and impacts. The later checks fail without their fixes too. Without the framing, the caption covers `mainBeam-01` at 390 × 844. Without the scroll reset, the second card opens 236 px down.

Before playback, `condenseTrack` cuts long still spans from each recording: it keeps 45 frames before the first break, 45 between movements and 30 at the end. Every kept frame is a recorded sample, and each replay ends in the recorded settled poses.

| Case | Recording | Replay |
| --- | ---: | ---: |
| The pump house | 1,800 frames | 699 frames |
| The caravan stop | 1,800 frames | 904 frames |
| The beacon tower | 1,800 frames | 680 frames |

The credits roll over the salt works, where Nell is now home. They show the closing line, then thanks, then any sections in `content/credits.json`, then the font licences. With no `content/credits.json`, the screen says that full credits will appear. Leaving the credits saves the hub as the current state.

A game closed on the final result, during the ending or behind its Settings continues at the start of the ending. The save has no field for the open case, so the final result is saved as `ending`. A game closed at the credits continues at the credits.

## Reproduce

```sh
npx vitest run tests/unit/core
npx playwright test -c tests/e2e/case3/playwright.config.ts --reporter=list
```

```text
solveCase(beacon-tower) = []; unique cause = storm-claims; 8 clues, 4 villagers, 10 statements, 5 causes
case 1 replay: 1800 → 699 frames
case 2 replay: 1800 → 904 frames
case 3 replay: 1800 → 680 frames
Test Files  13 passed (13)
     Tests  61 passed (61)

Replay lengths in frames: {"pump-house":720,"caravan-stop":960,"beacon-tower":710}
✓ the player solves the beacon tower from the hub, sees the ending and reaches the credits (15.5s)
✓ case 3, the ending and the credits read in Chinese without English or clipped text (12.5s)
✓ a game closed at the final result, in the ending or at the credits continues there (17.1s)
✓ the evidence and the whole explanation stay in reach in narrower windows and at the largest text (16.3s)
4 passed
```

The playthrough steps each replay in 60-frame chunks, so its replay lengths are rounded up to the next chunk. The Chinese run uses the no-English and overflow audit from `tests/e2e/localization`, at 1920 × 1080 and 1280 × 720. It covers clue names, every statement, the notebook, the board, the retry, the result, each ending card and the credits.

These captures come from a sandbox that cannot open a local port. They show the same `VITE_TEST_HOOKS=1` release build, served to Chromium through Playwright request routing instead of `vite preview`. The configuration in this folder uses `vite preview`.
