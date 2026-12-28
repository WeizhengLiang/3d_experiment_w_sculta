# The pump house

**Writer’s estimate for a first visit is 11–16 minutes.** Allow one minute to get oriented and watch the 30-second storm, 5–7 minutes to orbit the wreck and inspect five pieces, 2–3 minutes to hear six statements from Ivo and Nell, and 3–5 minutes to compare the notebook entries and build three links. A first-time playtest would verify the estimate.

The beam’s landing tests Nell’s account of a westward push. Its torn ends test her claim about a saw. Salt over the iron plate and under the roof sheet tests Ivo’s recollection of which landed first. Examining the bolt fragment and its seat unlocks his testimony about the two sounds. Of the four proposed causes, only the rusted keeper bolt fits the evidence.

## Playwright and solver

Run `npx playwright test -c tests/e2e/case1/playwright.config.ts --reporter=list` from the project root. The Chromium runs use the built game on WebGL 2. The fresh runs use Start and Begin, then step 1,800 game frames. One collects the five fragments with the pointer. The other uses the keyboard, submits the saw hypothesis, reads Ivo’s feedback and corrects the cause. Both check all six statements, the notebook, the three contradictions and the solved result.

Once the storm has loaded, Playwright pauses browser timers. The game hook draws the storm, the settled wreck and the result on demand. A local diagnostic counted WebGL `drawElements` calls from the first interview through the third board link. The count fell from 90,009 to zero on the fresh pointer run.

The pointer playthrough projects each shard’s world position through the camera that rendered the frame. It checks the hover name before clicking. Where the bolt and plate overlap, it tries nearby points around the projection. A second run resizes the viewport to 1024 × 768 before collecting the same five clues. On the original game the fixed first click at that size selected the middle beam instead of the end.

The original case-content screenshots cover three stages of the investigation.

- [Storm at frame 850](storm.webp)
- [Investigation at frame 1,800](investigate.webp)
- [Solved result](result.webp)

## Clue picking

The sweep covers the 1280 × 720 viewport at frame 1,800 from the default investigation camera. Starting at (0, 0), it dispatches a pointer move every 4 CSS pixels on both axes wherever the canvas receives input. Each hover counts for 16 px². Both columns use the same Chromium sweep on macOS and the same collapse recording. The baseline build uses local main at `93b653e`. The “After” build uses the issue branch at `a081e16`. A zero means the grid missed every targetable position for that object.

| Clickable | Before (px²) | After (px²) | Live-region text after the fix |
| --- | ---: | ---: | --- |
| `mainBeam-01` | 48 | 4,096 | Broken beam end |
| `mainBeam-02` | 2,448 | 5,200 | Beam section |
| `boltPlate-01` | 480 | 2,912 | Iron plate |
| `boltPlate-02` | 480 | 2,048 | Plate fragment |
| `keeperBolt-03` | 0 | 1,184 | Bolt fragment |
| `pump-keeper` | 3,824 | 4,592 | Ivo |
| `neighbour` | 4,576 | 5,776 | Nell |

The supplied Linux CI run at `a081e16` measured 5,568 px² for Ivo. Its other six rows matched the macOS run, including all five clues.

The original review at `a06ee29` reported 12 px² for the first plate, 52 px² for the bolt and 248 px² for the second plate. That build predates the collider and track rebake at `cb25612`. Each of those reported areas falls between multiples of 16 px², so the original figures and this grid use different counting or sampling conventions.

Before the first break, Tab announces only Ivo and Nell. At frame 820 it also reaches the plate and bolt fragments. The beam becomes available at frame 843. The case test waits for the hub to finish downloading the pieces GLB before opening the pump house. Playwright counted three requests for that URL on main and one on the issue branch. The scene test also checks that reloading the diorama on the same page reuses the file.

At frame 820 the two plate shards and three keeper-bolt shards still meet at the joint. The left crop shows the break as drawn. The right crop hides the impact dust at the same paused frame so the bolt head and plate are visible. The browser test checks that every shard retains its member’s frame-819 exterior material and shares its darker inner material with its siblings.

![Frame 820 at the joint, with the storm dust on the left and the material inspection on the right](fasteners-break-820.webp)

At frame 843 the three shards form the horizontal beam just below the front gable. The left end and middle section are clickable. The material test compares their exterior material with the intact beam at frame 842, checks the darker fracture faces and compares both clue shards with the third shard.

![The horizontal front beam at its break tick, frame 843](beam-break-843.webp)

The scene material test reads every baked inner face from the shipped pieces GLB and compares its linear RGB channels with the material used for drawing. This covers clay wall pieces as well as wood and metal. For example, the first clay wall shard previously rendered its red channel at 0.173. It now retains the baked value of 0.332.

## Case intro

The intro shows the case title and what to watch while the diorama and the collapse track load. Begin replaces the loading line, and takes focus, once both are ready and the first frames of the scene are drawn. Until then the loading screen stays, because a slow renderer can take seconds to compile the shaders of a new scene. The storm waits for it: the case test steps 1,800 game frames on the ready intro and finds no storm phase and no break. After Begin, the loading screen covers the first storm frame, which can block the page for a second or more. Pause appears once that frame is on show. The first image was taken with the track download held. [Case intro](../../../../src/ui/intro.tsx)

![The pump house intro with its introduction, the line "The scene is loading…" and the download progress](intro-loading.webp)

![The same intro when the scene is ready, with the Begin button](intro-ready.webp)

## Project checks

On macOS with Chromium and SwiftShader, `CI=1 npm run check` passed typechecking and 184 unit tests, with two skipped. Across the stream and smoke suites, 68 browser tests passed, including all nine case 1 tests and all 19 scene tests. Suites after the loading suite ran separately.

Two release-loading tests fail at the same assertion. They require a new fetch timing entry for every file when the case opens. The scene uses the pieces GLB already downloaded in the hub, so its row has zero transferred bytes and no second fetch. The case 1 test verifies reuse by counting browser requests across the hub and storm and focusing the actual shards after their release. [Release-loading assertion](../../loading/release.spec.ts#L33)

`node --test assets/dioramas.test.mjs tools/assets/*.test.mjs tools/budgets/*.test.mjs` passed all 14 checks. Both cold byte budgets passed. The project defines no lint script.
