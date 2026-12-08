# Pump-house fracture and recording

Run these commands from the project root after `npm ci`. The fracture and proof scripts run headlessly in Blender. The recorder uses the project's Node version.

```sh
blender -b --python-exit-code 1 -P tools/fracture/fracture.py
node tools/bake/record.ts assets/bake/case1.json public/assets/tracks/case1.json
npm test -- tests/unit/fracture
blender -b --python-exit-code 1 -P tools/fracture/proof.py
```

The first command decodes the shipped pump house, intersects its members with fixed Voronoi cells in Blender, and writes the GLB and box-collider bake input. Adjacent cells share a displaced facet centre so their ridges fit back together. Sculta bisects the actual roof skin at the manufactured ridge. Each sheet keeps its original standing seams.

The bake assumes the pump house is placed at the diorama origin without rotation. Positions are metres, Y up. Each break's `objectId` names the intact GLB node. Each piece ID names a root node in the pieces GLB. Its local geometry is centred on the recorder's pivot. Set the node's world pose directly from the seven recorded values.

Fresh primitives use `metal.inner`, `wood.inner` or `clay.inner`. Their glTF material extras carry `kind` and `inner` for `look.material(kind, { inner: true })`. The track's `innerFaces` also marks the corresponding faces on the player's box proxies. The current player draws those proxies. Displaying the authored shards requires the scene and physics streams to resolve the intact subnodes and load the pieces GLB.

## Case 1 evidence

The rusted keeper bolt and its plate fail at 13.50 s. The main beam snaps at 14.05 s, travels east with the gust, and lands across the front apron. The bearing walls give way before the ridge opens at 15.08 s. The recorder uses the pump-house case's storm direction, seed and strength. The checked-in case fixture supplies the current preview weather.

| Members | Pieces |
| --- | ---: |
| Bolt plate, keeper bolt, lower pin | 2 + 3 + 1 |
| Main beam, east post, west post | 3 + 2 + 2 |
| East brace, west brace, king post | 1 + 1 + 1 |
| West wall, east wall, back wall | 4 + 4 + 4 |
| Window stile, sill, roof | 1 + 1 + 2 |
| **Total** | **32** |

The fragments add 2,720 triangles to the 30,760 triangles in the intact model manifest. The combined count is 33,480. The 30-second recording holds the settled poses through its last frame. [Diorama budgets](../../docs/bar.md#budgets)

Two independent Node recorder runs produced SHA-256 `ea6a4242edafda3aa6cd69028ead0489acccbcac1529fbb9651763887f2b9f5b`. The regression test compares a fresh recording with the shipped bytes.

The proof renders use the intact GLB and the recorded final transforms. The member sheet also shows the fracture faces with the pieces pulled apart at their release orientations. [Whole pump house](../../assets/fracture/pump-house.webp) · [Each member](../../assets/fracture/members.webp)
