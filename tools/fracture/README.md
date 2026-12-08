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

The intact model assigns some of the same space to different solids, including the post and beam joints and the window sill set into the masonry. The fracture build assigns that shared material to one owner and cuts the matching socket in its neighbour. It compares the union of each member's shards with a separately cut intact member. The bake's `jointVolume` measures the change from the original member volume, including intersections within the roof trim.

The jagged break surfaces and sockets make the shards concave. The builder splits each solid along face planes, fits a convex hull in each resulting cell, and checks coverage of the entire solid. The recorder attaches the Rapier hulls to one body per shard. Thirteen fixed solids include the plinth, pump, delivery pipe and individual wheel components. The hole in the rim and the openings between spokes remain open.

The recorder uses fixed substeps, gravity and the case wind. Drag depends on exposure, material and velocity relative to the wind. The tall panels receive their load above their centre. Once the whole pile has gone to sleep, a position solve resolves residual contacts between the cooked hulls and the ground. It eases those corrections into the shared interval of sleeping samples. The playback format remains version 1 with 60 Hz world poses in metres, Y up. The half extents and interior face indices remain available to the box fallback renderer.

The report reads the shipped GLB and final samples, measures contacts at each release, checks each roof sheet against the wheel throughout its fall, and runs the same recorder again in still air. The footprint table uses the case 1 test's original limits. [Measurements and clue landings](../../assets/fracture/case1-proof.md) · [Whole pump house](../../assets/fracture/pump-house.webp) · [Individual members](../../assets/fracture/members.webp)

The step-by-step face comparison also accepts two GLBs rendered with the same lighting and crop.

```sh
blender -b --python-exit-code 1 -P tools/fracture/proof.py -- /path/to/previous/pump-house.glb public/assets/pieces/pump-house.glb
```
