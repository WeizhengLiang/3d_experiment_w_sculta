# Caravan stop and beacon tower fracture proof

Both tracks contain 1,800 world-space samples at 60 Hz. The test starts the recorder twice in separate Node processes for each case and compares both outputs byte for byte with the shipped track.

| Case | Before release | Final frame | Recorded pieces | Intact diorama triangles | Shard triangles | Combined |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 2 · Caravan stop | [Before](case2-before.webp) | [After](case2-after.webp) | 19 | 36,640 | 6,934 | 43,574 |
| 3 · Beacon tower | [Before](case3-before.webp) | [After](case3-after.webp) | 21 | 32,296 | 8,708 | 41,004 |

The caravan has five cart pieces (3,688 triangles), twelve stall pieces (2,934) and two sand deposits (312). The stall count includes four planted post remnants. The intact totals include the standing scenery and villagers at the published placement counts. The limits are 400 recorded pieces and 150,000 triangles per diorama. [Scene inventory](../README.md#triangle-totals) · [Budgets](../../docs/bar.md#budgets)

## Case 2 · Sand over the wreck

The two axle journals separate at frame 120, the cart prop snaps at 121 and the stall framing releases at 135. The bake models the pre-storm takedown with tension on the stall supports and awning. A second pull frees the wedged southwest post at frames 360–380. Gravity and contact determine the landings. The empty bed settles by frame 394 and the canopy by 480, measured to within 2 mm and 0.005 radians of their pre-peak poses. The storm peaks at 810.

At frame 1,260 the windrows drop onto the exposed planks and canvas. Rays through the held sand measure the rendered surface of the wreck below it. All nineteen pieces hold their final pose from frame 1,343. Both deposits are visible from the same camera. [Layer render](case2-after.webp)

| Evidence | Final centre (X, Y, Z), metres |
| --- | --- |
| Empty cart bed, west side | −1.837, 0.429, 0.578 |
| Sand on the bed | −2.527, 0.451, 0.133 |
| Fallen canopy, stall side | 1.099, 0.595, −0.885 |
| Sand on the canopy | 1.152, 0.338, −1.377 |

## Case 3 · Rope cut at the southwest stake

At frame 760 the southwest guy separates on a single Sculta plane, 18% of the way from the stake to the tower. The timber frame begins to fail at 795. The surviving northeast guy loads the platform until the three remaining guys snap at 821. All 21 tower pieces hold their final poses from frame 1,379. The two cut faces are coplanar with opposite normals at release. Both cut faces are visible from the northwest in a ray test that includes every fallen shard and the footings. The close-up shows the southwest cut on the left and the southeast Blender snap on the right. [Rope faces](case3-rope-faces.webp)

| Evidence | Final centre (X, Y, Z), metres |
| --- | --- |
| Cut tail at southwest stake | −2.177, 0.030, 2.193 |
| Long cut end in the southwest approach | −0.086, 0.057, 1.502 |
| Lantern and platform east of the footings | 5.991, 1.190, −1.404 |

## Contact checks and hashes

The audit uses the cooked Rapier convex hulls at each release, including the sand arrival. Floor measurements use the rendered vertices at the final pose. Signed drift is the displacement projected onto the unit wind direction. The case 1 threshold treats travel up to 0.10 m upwind as contact movement.

| Measurement | Caravan stop | Beacon tower |
| --- | ---: | ---: |
| Convex cells on recorded pieces | 678 | 1,138 |
| Deepest release contact (2 mm limit) | 0.476 mm | 0.235 mm |
| Deepest final contact | 0.626 mm | 0.198 mm |
| Lowest final vertex below floor | <0.001 mm | 0.198 mm |
| Minimum signed drift | −0.072 m | +0.126 m |

| Shipped track | SHA-256 of each bake |
| --- | --- |
| [case2.json](../../public/assets/tracks/case2.json) | `072ca19c403717ecfb84cfd64d883a6e873f4252905c70e0c460db9100a9dc94` |
| [case3.json](../../public/assets/tracks/case3.json) | `c41a4e5f9bff58a1e663a7a39db84b8eeed32008a02b1d13e310c05780d86cb2` |

The renders show the authored breakables, their fixed supports and the recorded debris. Case 2 and 3 still need diorama manifests. Their bake inputs specify the rig placements and wind. The current case flow starts track playback at peak, so showing the early takedown and the first rope cut in motion requires playback from the storm’s opening frame. [Rebuild commands](../../tools/fracture/README.md#caravan-stop-and-beacon-tower) · [Case flow](../../src/case/flow.ts) · [Clue and geometry tests](../../tests/unit/fracture/caravan-beacon.test.ts)
