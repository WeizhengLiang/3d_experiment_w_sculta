# The pump house

**Writer’s estimate for a first visit is 11–16 minutes.** Allow one minute to get oriented and watch the 30-second storm, 5–7 minutes to orbit the wreck and inspect five pieces, 2–3 minutes to hear six statements from Ivo and Nell, and 3–5 minutes to compare the notebook entries and build three links. A first-time playtest would verify the estimate.

The beam’s landing tests Nell’s account of a westward push. Its torn ends test her claim about a saw. Salt over the iron plate and under the roof sheet tests Ivo’s recollection of which landed first. Examining the bolt fragment and its seat unlocks his testimony about the two sounds. Of the four proposed causes, only the rusted keeper bolt fits the evidence.

## Playwright and solver

Run `npx playwright test -c tests/e2e/case1/playwright.config.ts --reporter=list` from the project root. The Chromium runs use the built game on WebGL 2. The fresh runs use Start and step 1,800 game frames. One collects the five fragments with the pointer. The other uses the keyboard, submits the saw hypothesis, reads Ivo’s feedback and corrects the cause. Both check all six statements, the notebook, the three contradictions and the solved result.

Once the storm has loaded, Playwright pauses browser timers. The game hook draws the storm, the settled wreck and the result on demand. A local diagnostic counted WebGL `drawElements` calls from the first interview through the third board link. The count fell from 90,009 to zero on the fresh pointer run.

The pointer playthrough projects each shard’s world position through the camera that rendered the frame. It checks the hover name before clicking. Where the bolt and plate overlap, it tries nearby points around the projection. A second run resizes the viewport to 1024 × 768 before collecting the same five clues. On the original game the fixed first click at that size selected the middle beam instead of the end.

The original case-content screenshots cover three stages of the investigation.

- [Storm at frame 850](storm.webp)
- [Investigation at frame 1,800](investigate.webp)
- [Solved result](result.webp)

## Clue picking

The sweep covers the 1280 × 720 viewport at frame 1,800 from the default investigation camera. Starting at (0, 0), it dispatches a pointer move every 4 CSS pixels on both axes wherever the canvas receives input. Each hover counts for 16 px². The baseline ran on the unmodified game at `cb25612` using the same browser test and collapse recording.

| Clickable | Before (px²) | After (px²) | Live-region text after the fix |
| --- | ---: | ---: | --- |
| `mainBeam-01` | 48 | 4,096 | Broken beam end |
| `mainBeam-02` | 2,448 | 5,200 | Beam section |
| `boltPlate-01` | 480 | 2,912 | Iron plate |
| `boltPlate-02` | 480 | 2,048 | Plate fragment |
| `keeperBolt-03` | 0 | 1,184 | Bolt fragment |
| `pump-keeper` | 3,824 | 4,592 | Ivo |
| `neighbour` | 4,576 | 5,776 | Nell |

Before the first break, Tab announces only Ivo and Nell. At frame 820 it also reaches the plate and bolt fragments. The beam becomes available at frame 843. The pieces GLB produces one network request, including across diorama reloads on the same page.

At frame 843 the three shards form the horizontal beam just below the front gable. The left end and middle section are clickable. The material test compares their exterior material with the intact beam at frame 842, checks the darker fracture faces and compares both clue shards with the third shard.

![The horizontal front beam at its break tick, frame 843](beam-break-843.webp)

The case title and introduction resolve in the English catalog. The current intro screen displays a loading heading while the diorama opens. [Case intro](../../../../src/ui/overlay.tsx)

## Project checks

On macOS with Chromium and SwiftShader, `CI=1 npm run check` passed typechecking, 151 unit tests and all 60 stream and smoke browser tests. These include eight case 1 tests and 19 scene tests. The optional Blender rebake was skipped. The separate asset command, `node --test assets/dioramas.test.mjs tools/assets/*.test.mjs`, passed all 11 checks. The project defines no lint script.
