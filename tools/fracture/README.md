# Pump-house fracture and recording

Run from the project root with the locked npm dependencies installed. The checked-in pieces were exported with Blender 5.3.0. The recorder uses the Node version in `.nvmrc`.

```sh
blender -b -t 1 --python-exit-code 1 -P tools/fracture/fracture.py
node tools/bake/record.ts assets/bake/case1.json public/assets/tracks/case1.json
CASE1_REBAKE=1 npm test -- tests/unit/fracture
node tools/fracture/report.mjs
blender -b --python-exit-code 1 -P tools/fracture/proof.py
```

The fracture script decodes the shipped pump house and intersects each snapped member with closed Voronoi cells. Adjacent cells share ridges and valleys on their mating faces. Diagonal braces are fractured across their grain. Sculta bisects the roof skin at the ridge and each panel keeps its standing seams.

The collider boxes fit inside the joinery. Separate contact patches accommodate the bolt head, lower pin, strap, beam and posts at the front of the house. The east wall boxes sit on either side of the window. The recorder uses the same pose for a box and its GLB node. This keeps the intact mesh assembled at release.

The bake assumes the pump house is at the diorama origin without rotation. Positions are metres, Y up. Each break's `objectId` names the intact GLB node. Every piece ID names a root node in the pieces GLB. Set its world pose directly from the seven recorded values.

Fresh primitives use `metal.inner`, `wood.inner` or `clay.inner`. Their glTF material extras carry `kind` and `inner` for `look.material(kind, { inner: true })`. The track's `innerFaces` marks the corresponding faces on the player's box proxies. The player in this checkout draws those boxes. The proof renders use the authored GLBs that the shard integration in #52 will display.

## Case 1 evidence

The plate and rusted keeper bolt fail at frame 820 (13.67 s). The beam follows at frame 843 (14.05 s). The case wind acts from frame 835 through frame 999, covering the fall of the walls and roof. All 38 pieces land downwind. The still-air control moves each beam shard less than 4 mm along the wind axis. [Overlap and drift tables, mesh measurements and bake hashes](../../assets/fracture/case1-proof.md)

The regular unit suite measures the shipped pieces and re-records the track. Setting `CASE1_REBAKE=1` also rebuilds the GLB, collider input and track twice in temporary directories. To regenerate the close-up sheet, give the proof script the previous and current pieces GLBs. [Break faces](../../assets/fracture/break-faces.webp) · [Whole pump house](../../assets/fracture/pump-house.webp) · [Each member](../../assets/fracture/members.webp)

```sh
blender -b --python-exit-code 1 -P tools/fracture/proof.py -- /path/to/previous/pump-house.glb public/assets/pieces/pump-house.glb
```
