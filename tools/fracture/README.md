# Pump-house fracture and recording

Run from the project root with the locked npm dependencies, Blender 5.3.0, uv and the Node version in `.nvmrc`. The hull builder declares its pinned Python dependencies in the script.

```sh
blender -b -t 1 --python-exit-code 1 -P tools/fracture/fracture.py
node tools/fracture/record.mjs assets/bake/case1.json public/assets/tracks/case1.json
node content/dioramas/build-pump-clues.mjs
CASE1_REBAKE=1 npm test -- tests/unit/fracture
node tools/fracture/report.mjs > assets/fracture/case1-proof.md
blender -b --python-exit-code 1 -P tools/fracture/proof.py
```

The fracture script decodes the shipped pump house and intersects each snapped member with a jagged Voronoi cutter. Diagonal braces split across the grain. Sculta bisects the roof skin at the ridge. Each panel retains its folded seams and the west panel carries the ridge cap.

The intact model assigns some of the same space to different solids, including the post and beam joints and the window sill set into the masonry. The fracture build assigns that shared material to one owner and cuts the matching socket in its neighbour. The fittings, roof skins and main beam retain their bearing surfaces. The posts and masonry receive the seating cuts. The build compares the union of each member's shards with a separately cut intact member. The bake's `jointVolume` measures the change from the original member volume, including intersections within the roof trim.

The jagged break surfaces and sockets make the shards concave. The builder splits each solid along face planes, fits a convex hull in each resulting cell, and checks coverage of the entire solid. The recorder attaches the Rapier hulls to one body per shard. Thirteen fixed pump-house solids include the plinth, delivery pipe and individual wheel components. The build also reads the surrounding models from the diorama manifest, applies their game transforms and fits hulls to each closed component. This preserves openings between spokes, rails and fence boards.

The recorder steps one Rapier world for the whole storm. Each released rigid body can exchange impulses with every other released body. The storm load follows a logarithmic height profile. Its transverse velocity diverges about the house centreline and rotates with the wind direction. Drag uses wind-relative velocity at the centre of pressure and the area presented by the rotating fragment. The body dimensions and material determine its drag response, density and angular damping. During the staggered release the recorder takes smaller substeps to resolve simultaneous contacts in the fitted sockets. A positional solver shares residual separation between the live bodies by inverse mass and accounts for ground support. Touching pieces can sleep together after 30 quiet samples. Playback uses 60 Hz world poses in metres and the version 1 track format.

The clue generator prints the five manifest model entries. Copy them to the matching model IDs in `content/dioramas/pump-house.json` after rebuilding the pieces. The case 1 playthrough checks the result against the generator.

The audit measures the rendered vertices and the cooked convex cells at every track sample. A diagnostic replay checks the closing speed at the contact point, counts impacts for each physical pair and identifies the incoming body at a wake. A collision can transmit through an intervening shard in the same solver substep. The report includes those contacts, the still-air control and the case measurements on main.

To regenerate the contact sheet, start the game with `VITE_TEST_HOOKS=1 npm run dev` and pass its local URL to the capture script.

```sh
node tools/fracture/film-sheet.mjs http://localhost:5173 assets/fracture/case1-film.webp
```

[Measurements and case facts](../../assets/fracture/case1-proof.md) · [Default camera every ten frames](../../assets/fracture/case1-film.webp) · [Whole pump house](../../assets/fracture/pump-house.webp) · [Individual members](../../assets/fracture/members.webp)

The step-by-step face comparison also accepts two GLBs rendered with the same lighting and crop.

```sh
blender -b --python-exit-code 1 -P tools/fracture/proof.py -- /path/to/previous/pump-house.glb public/assets/pieces/pump-house.glb
```
