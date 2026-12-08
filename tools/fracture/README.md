# Pump-house fracture and recording

Run from the project root with the locked npm dependencies, Blender 5.3.0, uv and the Node version in `.nvmrc`. The hull builder declares its pinned Python dependencies in the script.

```sh
blender -b -t 1 --python-exit-code 1 -P tools/fracture/fracture.py
node tools/fracture/record.mjs assets/bake/case1.json public/assets/tracks/case1.json
CASE1_REBAKE=1 npm test -- tests/unit/fracture
node tools/fracture/report.mjs > assets/fracture/case1-proof.md
blender -b --python-exit-code 1 -P tools/fracture/proof.py
```

The fracture script decodes the shipped pump house and intersects each snapped member with a jagged Voronoi cutter. Diagonal braces split across the grain. Sculta bisects the roof skin at the ridge. Each panel retains its folded seams and the west panel carries the ridge cap.

The intact model assigns some of the same space to different solids, including the post and beam joints and the window sill set into the masonry. The fracture build assigns that shared material to one owner and cuts the matching socket in its neighbour. The fittings, roof skins and main beam retain their bearing surfaces. The posts and masonry receive the seating cuts. The build compares the union of each member's shards with a separately cut intact member. The bake's `jointVolume` measures the change from the original member volume, including intersections within the roof trim.

The jagged break surfaces and sockets make the shards concave. The builder splits each solid along face planes, fits a convex hull in each resulting cell, and checks coverage of the entire solid. The recorder attaches the Rapier hulls to one body per shard. Thirteen fixed pump-house solids include the plinth, delivery pipe and individual wheel components. The build also reads the surrounding models from the diorama manifest, applies their game transforms and fits hulls to each closed component. This preserves openings between spokes, rails and fence boards.

The recorder steps one Rapier world for the whole storm. All 38 bodies exchange contact impulses with each other and the fixed scenery. It obtains wind from the game's world service, keeps the staggered releases and the 835–999 wind window, and samples the flow at every physics substep. Each impulse uses the current velocity at the centre of pressure. Touching pieces can sleep together after 30 quiet samples. Playback uses 60 Hz world poses in metres and the version 1 track format.

## Recorder changes and the checks that required them

The local main revision, `aae59af`, applies its wind impulse at the body origin. The material coefficients, centre-of-pressure offsets, height exposure and 18-frame gust described in issue 57 are in `3b28f8e:tools/fracture/record.ts`. That revision supplies the starting force law. The field comes from the same `worldSystem` registry entry as the game. Its clock and gust advance at 60 Hz. Each physics substep samples the field at the current position and evaluates drag using the current velocity at the pressure point.

| Check | Observation before the change | Change in this bake |
| --- | --- | --- |
| Release and transient overlap (2, 7) | Removing projection with the archived contact settings left releases up to 4.063 mm deep. | Use the hardware's 5 cm solver length scale, 0.1 mm contact error and 5 mm prediction. Use kg with the centimetre-scale hulls. Moving hulls have zero contact skin. |
| Free fall and alternating poses (12, 14, 15) | The archived drop took 27% longer than free fall and landed 36% slower. The braces alternated poses, and the recorder sampled wind four times in 36 substeps. | Apply drag at every substep. All pieces use linear damping 0.05 and angular damping 0.5. The force follows relative air velocity in three dimensions. |
| Sliding and spin (8, 12, 13) | With the restored material law, a beam slid 1.184 m with little rotation and a brace reached 39.35 rad/s between poses. | Load metal and clay by the exposed fraction of their broad face, projected along relative airflow. Keep the rough apron and give the fixed solids a friction coefficient of 0.55. |
| Transient overlap and spin (7, 12) | Applying broad-panel drag of 3.6 to metal sheets still gave a 10.018 mm intersection and a 60.35 rad/s sample. The metal coefficient of 0.65 brought peak spin to 35.62 rad/s with one continuous-collision substep. | Use 0.65 for metal and allow four continuous-collision substeps so a fast piece can resolve more than its first impact within a step. |
| Beam landing (16) | With those changes, timber drag of 1.35 carried the third beam 4.060 m. | Use 0.85 for all timber. The three beam landings are 0.994, 1.155 and 1.437 m downwind. |

Two acceptance tests still fail. The three upwind landings beyond 0.1 m are `kingPost-01` by 0.834 m, `wallWest-02` by 0.311 m and `roof-01` by 0.337 m. Nine wall pieces remain standing, so the older check requiring every wall to drop 0.1 m during the gust also fails. The keeper-bolt clue ends at X = 1.877 m, 0.188 m inside the east-post limit. The story table records the new landing alongside main for coordinator review.

## Film review

In the opening camera the ridge separates after the first fasteners release. The east sheet tips onto the apron and the west sheet settles across the front. The wheel stays visible between them. The east and back walls remain standing. The debris silhouette holds through frame 1799. In the consecutive-frame crops, `braceEast-01` rotates through horizontal around frame 1002 and continues onto its other face. The rust-coloured face of `keeperBolt-01` comes into view over frames 903–906. Both sequences turn continuously.

The storm attaches the five clue shards from the pieces GLB at their recorded break ticks. The `clickablePieces` map in `content/dioramas/pump-house.json` names each shard. All five can be picked from the default investigation camera, including the keeper bolt beside the plate. A rebake must preserve the 38 piece IDs. The case 1 pointer playthrough projects each clue from its recorded position and checks its spoken name before selecting it. [Hover areas and break-frame captures](../../tests/e2e/case1/proof/README.md#clue-picking)

The audit measures the rendered vertices and the cooked convex cells at every track sample. A diagnostic replay checks the closing speed at the contact point, counts impacts for each physical pair and identifies the incoming body at a wake. A collision can transmit through an intervening shard in the same solver substep. The report includes those contacts, the still-air control and the case measurements on main.

To regenerate the contact sheet, start the game with `VITE_TEST_HOOKS=1 npm run dev` and pass its local URL to the capture script.

```sh
node tools/fracture/film-sheet.mjs http://localhost:5173 assets/fracture/case1-film.webp
```

[Measurements and case facts](../../assets/fracture/case1-proof.md) · [Default camera every ten frames](../../assets/fracture/case1-film.webp) · [Fastest shard at consecutive frames](../../assets/fracture/case1-spin.webp) · [Whole pump house](../../assets/fracture/pump-house.webp) · [Individual members](../../assets/fracture/members.webp)

The step-by-step face comparison also accepts two GLBs rendered with the same lighting and crop.

```sh
blender -b --python-exit-code 1 -P tools/fracture/proof.py -- /path/to/previous/pump-house.glb public/assets/pieces/pump-house.glb
```

## Caravan stop and beacon tower

Build the named intact rigs, fracture libraries and compound colliders from the shipped Sculta models. Each command runs from the project root with the same dependencies as case 1. The Blender script accepts either case number independently.

```sh
OPENBLAS_NUM_THREADS=1 blender -b -t 1 --python-exit-code 1 -P tools/fracture/caravan_beacon.py -- 2 3
node tools/fracture/record.mjs assets/bake/case2.json public/assets/tracks/case2.json
node tools/fracture/record.mjs assets/bake/case3.json public/assets/tracks/case3.json
blender -b -t 4 --python-exit-code 1 -P tools/fracture/case_proof.py -- 2 3
npm test -- tests/unit/fracture/{caravan-beacon,film-caravan-beacon}.test.ts
```

The recorder accepts finite tension loads with world-space attachment and anchor positions in metres, a peak force in newtons and an interval in 60 Hz frames. The force ramps in and out over a half sine wave and acts at the moving attachment point. An anchored fragment stays fixed. A group with `arrives` first enters the collision world on its release frame. Case 2 uses this for the sand. The builder runs a dry recording, fits a windrow to each exposed surface, then records the deposits falling onto the settled wreck. Each deposit has the friction of salt from its first frame. The recorder sets linear and angular damping once per body, from its material and shape. The solver uses a fixed contact frequency for the entire recording. It uses 150 Hz for the caravan’s narrow axle journals and 600 Hz for the beacon and pump house.

Use the positions and Y-axis rotations in each bake input’s `models` array for the diorama placements. Each model uses `public/assets/pieces/<id>-rig.glb` for the intact geometry and `public/assets/pieces/<id>.glb` for the shard library. The empty `storm-sand` rig uses the salt material. The track stores shard poses in world coordinates.

[Before and after renders, counts and bake hashes](../../assets/fracture/caravan-beacon-proof.md)
