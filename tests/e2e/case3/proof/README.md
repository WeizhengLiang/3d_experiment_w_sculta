# The beacon tower and the ending

**Writer’s estimate for a first visit is 15–20 minutes, plus 1–2 minutes for the ending.** This estimate awaits a first-time human playtest.

The intro asks the player to watch the four guy ropes. The southwest guy ends in one flat face, while the other three end in torn strands of uneven length. This is the snapped-against-cut rule. Each earlier case also leaves one clue in this diorama:

- **The pump house.** Ivo has brought the rusted keeper bolt from the pump house. He files the southwest stake ring, which is sound iron, so Rafi’s claim that the ring rusted through fails.
- **The caravan stop.** Rafi’s old axle, lashed under his cart for the guild assessor, ends in two flat cut faces. In the case 2 recording, `cart-bearing` is a cut break. This disproves “it pulled out of the hub”.

The answer is that Rafi cut the rope so the storm would take the blame and the guild would pay. It needs the cut rope, the old axle, the early claims and the lamp lying downwind. Ira’s hook knife, under unbroken dust, rules out the keeper.

| Storm, frame 1,065 | Investigation, frame 1,800 | Correct result |
| --- | --- | --- |
| [![The beacon tower falling east, with the southwest guy cut](storm.webp)](storm.webp) | [![The tower wreck east of the footings, with the hut, notice, cart, barrow and four villagers](investigate.webp)](investigate.webp) | [![The case result and the Continue button that leads into the ending](result.webp)](result.webp) |

| Ending: the pump house | Ending: the caravan stop | Ending: the beacon tower |
| --- | --- | --- |
| [![The pump house replay with its true cause](ending-pump-house.webp)](ending-pump-house.webp) | [![The caravan stop replay with its true cause](ending-caravan-stop.webp)](ending-caravan-stop.webp) | [![The beacon tower replay with its true cause](ending-beacon-tower.webp)](ending-beacon-tower.webp) |

| Credits | 尾声：信标塔 | 制作人员 |
| --- | --- | --- |
| [![The closing line and credits over the salt works](credits.webp)](credits.webp) | [![The beacon replay in Chinese](ending-zh.webp)](ending-zh.webp) | [![The credits in Chinese](credits-zh.webp)](credits-zh.webp) |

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

The ending replays each case’s recording in its own diorama, in hub order, under dusk light, with the true cause and a closing note. The player moves on with Next, and the last button rolls the credits. Before playback, `condenseTrack` cuts long still spans from each recording: it keeps 45 frames before the first break, 45 between movements and 30 at the end. Every kept frame is a recorded sample, and each replay ends in the recorded settled poses.

| Case | Recording | Replay |
| --- | ---: | ---: |
| The pump house | 1,800 frames | 699 frames |
| The caravan stop | 1,800 frames | 904 frames |
| The beacon tower | 1,800 frames | 680 frames |

The credits roll over the salt works, where Nell is now home. They show the closing line, then thanks, then any sections in `content/credits.json`, then the font licences. With no `content/credits.json`, the screen says that full credits will appear. A game saved during the ending or the credits continues at the credits. Leaving the credits saves the hub as the current state.

## Reproduce

```sh
npx vitest run tests/unit/core
npx playwright test -c tests/e2e/case3/playwright.config.ts --reporter=list
```

```text
solveCase(beacon-tower) = []; unique cause = storm-claims; 7 clues, 4 villagers, 10 statements, 5 causes
case 1 replay: 1800 → 699 frames
case 2 replay: 1800 → 904 frames
case 3 replay: 1800 → 680 frames

Replay lengths in frames: {"pump-house":720,"caravan-stop":960,"beacon-tower":710}
✓ the player solves the beacon tower from the hub, sees the ending and reaches the credits
✓ case 3, the ending and the credits read in Chinese without English or clipped text
✓ a game saved during the ending continues at the credits, then at the salt works
3 passed
```

The playthrough steps each replay in 60-frame chunks, so its replay lengths are rounded up to the next chunk. The Chinese run uses the no-English and overflow audit from `tests/e2e/localization`, at 1920 × 1080 and 1280 × 720. It covers clue names, every statement, the notebook, the board, the retry, the result, each ending card and the credits.

These captures come from a sandbox that cannot open a local port. They show the same `VITE_TEST_HOOKS=1` release build, served to Chromium through Playwright request routing instead of `vite preview`. The configuration in this folder uses `vite preview`.
