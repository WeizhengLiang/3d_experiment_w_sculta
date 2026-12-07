# Game concept: After the Salt Storm (working title)

Status: accepted by the owner on 2026-12-07 ("start making the game you just proposed").
The roll record is [decisions/concept-plan.json](decisions/concept-plan.json). Repeat it with the top-down-narrowing skill script and seed 3889148759.

## Roll result (seed 3889148759, no rerolls)

| Step | Pick | Pool size |
| --- | --- | --- |
| 1 Big genre | Adventure | 8 |
| 2 Sub-genre | Puzzle adventure | 4 |
| 3 Sub-sub-genre | Point-and-click | 4 |
| 4 Setting | Desert salt flats with storms | 12 |
| 5 Art direction | Toy diorama: clay materials and tilt-shift | 9 |
| 6 Tech showcase | Real-time destruction (fracture + physics) | 10 |
| 7 Interaction model | Dialogue and deduction: talk, ask, accuse | 4 |
| 8 Protagonist | A salt harvester whose family works the flats | 5 |
| 9 Role of destruction | Each storm breaks the scene; the player solves the rubble | 4 |
| 10 Structure and scope | 3 dioramas linked by a hub, about 45 minutes | 3 |

Logic check: every pick fits the picks above it, so no axis was rerolled.

## Pitch

Salt storms cross the flats each season and break what people build.
You are a salt harvester. After each storm, you walk a clay diorama of the wreck.
You read how things broke, question your neighbours, and decide one thing:
was it the storm, or did someone help it?

## Core loop (one case, about 15 minutes)

1. **Watch.** The storm hits the diorama in real time. Buildings break and fall.
   The player can turn the camera and watch from any side.
2. **Examine.** The player clicks debris. Each clue goes into a notebook.
   Example clues: a beam that fell against the wind, a rope cut clean, a cart under the first layer of sand.
3. **Talk.** The player questions two or three villagers. Their statements can contradict the rubble.
4. **Deduce.** On a deduction board, the player links a statement to a clue that contradicts it.
   Then the player names the cause. A wrong answer gives a reaction and a retry, not a game over.

## Destruction as evidence

The physics must tell the truth, so the clues need rules the player can learn:

- **Fall direction against wind direction.** Dust streaks show the wind. A thing that fell against it was pushed.
- **Snapped against cut.** A snapped piece has jagged faces. A cut piece has one clean, flat face.
  Inner faces use a fresh, darker clay colour, so the difference reads from a distance.
- **Order of layers.** Sand covers what was down before the storm peaked. Debris on top fell later.

## Structure (draft story, owner can change it)

- **Hub:** the harvester's family salt works at the edge of the flats. It changes after each case.
- **Case 1, the pump house (teaches the rules).** The brine pump house falls. The cause is a rusted bolt.
  The lesson: not every collapse is a crime.
- **Case 2, the caravan stop.** A trader's cart and stall fall, and the salt cargo is gone.
  The trader blames the storm. The layers show that the cart fell before the storm came.
- **Case 3, the beacon tower (finale, biggest collapse).** The tower that guides people across the flats falls.
  A guy rope was cut clean. The cut links the three cases to one plan.

## Art direction

- **Clay:** matte clay with tool marks and fingerprints, soft wrap lighting and contact shadows.
- **Triplanar texturing:** the clay shader projects its detail in world space, so meshes need no UV maps.
  This removes Sculta's biggest gap (UV control).
- **Tilt-shift lens:** a strong depth of field makes each scene read as a miniature on a table.
- **Stop-motion characters:** clay figures animate on steps (12 frames per second).
  This is a style choice, and it also keeps animation work small.
- **Salt flats:** white crust in hexagon plates, brine pools that reflect the sky, a warm key light that the storm darkens.

## Technical plan (browser)

- **Renderer:** three.js `WebGPURenderer` with node materials, and the WebGL 2 fallback it includes.
- **Storm:** GPU particles for salt and dust (WebGPU compute), driven by one wind field.
  Physics uses the same wind field. The WebGL fallback uses fewer particles.
- **Destruction:** buildings are fractured offline into pieces (Blender for snapped pieces, Sculta for cut pieces). At the break, the intact mesh is swapped for its pieces.
  Rapier (WASM) simulates the pieces.
- **Evidence stays the same every time:** the collapse that holds clues is recorded from a physics run at build time.
  The game replays it as a transform track. Only small debris and particles run live.
- **Dialogue:** typed JSON data with a zod schema. The scored tool run replaced inkjs, because the board and the solver read statements as data.
- **Deduction board and notebook:** HTML and CSS over the canvas, for fast work, sharp text and keyboard access.
- **Budgets:** see [bar.md](bar.md).

## Where Sculta fits

- Hard-surface buildings: pump house, sheds, carts, boardwalks, tanks, pipes and the beacon tower, at exact sizes.
- Fracture: boolean cuts make closed (watertight) pieces. A "cut" piece and a "snapped" piece can come from one script.
- Clay forms: its subdivided shapes look smooth and soft, which suits clay.
- Not Sculta: characters' rigs and animation, and particles. Use other tools for those.

## Accessibility notes

- Limit lightning flashes. Offer reduced camera shake and reduced motion.
- Clues never rely on colour alone: fracture shape and layer position also carry them.
- Full keyboard play for the notebook, the dialogue and the deduction board.

## Milestones

1. **Vertical slice:** case 1 only. One diorama, one storm, one recorded collapse, five clues,
   two villagers, the deduction board and an ending. This proves the art and the technology.
2. **Full game:** the hub, case 2 and case 3.
3. **Finish:** audio, accessibility, performance on low-end laptops, loading, then a private preview.

## Main risks

- Writing a fair mystery is harder than the technology. Test each case on a person who has not seen it.
- Physics in the browser can drop frames. The recorded collapse and the debris cap control this.
- Clue pieces must stay clickable after the collapse. Check that no clue ends under other debris.
