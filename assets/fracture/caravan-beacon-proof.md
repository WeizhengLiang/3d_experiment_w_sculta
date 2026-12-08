# Caravan stop and beacon tower fracture proof

Both tracks contain 1,800 world-space samples at 60 Hz. The test starts the recorder twice in separate Node processes for each case and compares both outputs byte for byte with the shipped track.

| Case | Before release | Final frame | Recorded pieces | Intact diorama triangles | Shard triangles | Combined |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| 2 · Caravan stop | [Before](case2-before.webp) | [After](case2-after.webp) | 19 | 36,640 | 6,934 | 43,574 |
| 3 · Beacon tower | [Before](case3-before.webp) | [After](case3-after.webp) | 19 | 32,296 | 9,474 | 41,770 |

The caravan has five cart pieces (3,688 triangles), twelve stall pieces (2,934) and two sand deposits (312). The stall count includes four planted post remnants. The tower has eight guy-rope pieces, four braced posts, four cross-tie assemblies, two ladder sections, and the lantern and platform. The intact totals include the standing scenery and villagers at the published placement counts. The limits are 400 recorded pieces and 150,000 triangles per diorama. [Scene inventory](../README.md#triangle-totals) · [Budgets](../../docs/bar.md#budgets)

## Case 2 · Sand over the wreck

The axle journals separate at frame 120 and the cart prop snaps at 121. The stall frame and lintel release at 135. Each takedown load rises and falls in a half sine. Frame intervals include the start and exclude the end.

| Attachment | Frames at 60 Hz | Peak force | Direction |
| --- | ---: | ---: | --- |
| Four stall posts, 0.40 m above each piece centre | 135–205 | 650 N each | Towards a point 4 m west, 0.10 m forward and 1.60 m above grade |
| Canopy centre | 141–211 | 900 N | West towards the aisle at Y = 0.08 m, Z = 2 m |

Gravity and contact place the cart bed and canopy. They settle within 2 mm and 0.005 radians of their pre-peak poses by frames 311 and 344 respectively. The storm peaks at frame 810. At frame 1,260 two windrows drop from 12 mm above the exposed surfaces. Final-frame rays find a visible sand layer on both structures. All nineteen pieces hold from frame 1,298. [Layer render](case2-after.webp)

| Evidence | Final centre (X, Y, Z), metres |
| --- | --- |
| Empty cart bed, west side | −2.286, 0.440, −0.714 |
| Sand on the bed | −2.992, 0.465, −0.190 |
| Fallen canopy, stall side | 1.179, 0.890, 0.728 |
| Sand on the canopy | 1.030, 0.662, 1.205 |

## Case 3 · Rope cut at the southwest stake

At frame 760 the southwest guy separates on a Sculta plane, 18% of the distance from stake to platform. At frame 795 the timber frame fractures. The two diagonals and crossbar stay lashed at each X joint, and both ladder rails snap between rungs. The surviving northeast guy pulls the platform towards its stake from frame 795 through 820 with a half-sine load peaking at 4,500 N. At 821 the three remaining guys snap and that tension ends. The eastward gust acts from frame 805 through 1,039. All nineteen pieces hold their final poses from frame 1,366.

The two southwest cut faces start coplanar with opposite normals. Final-frame rays from the northwest reach both directly. The close-up shows the flat southwest cut on the left and the southeast Blender snap on the right. [Rope faces](case3-rope-faces.webp)

| Evidence | Final centre (X, Y, Z), metres |
| --- | --- |
| Cut tail at southwest stake | −2.200, 0.030, 2.191 |
| Long cut end in the southwest approach | −0.109, 0.157, 1.619 |
| Lantern and platform east of the footings | 6.932, 1.223, 0.139 |

## Contact checks and hashes

The audit measures the rendered vertices against the floor and every cooked hull against other pieces and fixed solids at each frame. Structural and planted pieces are present from frame zero. The salt deposits enter on frame 1,260. Linear and angular damping stay constant for each body. The iron wheels and axle use 1 and 5, open timber frames use 0.3 and 1, waxed rope uses 0.05 and 10, and other pieces use 0.05 and 0.5.

| Whole-film maximum | Caravan stop | Beacon tower | Limit |
| --- | ---: | ---: | ---: |
| Mesh below floor | 1.325 mm | 1.667 mm | 10 mm |
| Hull overlap | 3.801 mm | 3.684 mm | 10 mm |
| Consecutive frames over 5 mm, floor / hull | 0 / 0 | 0 / 0 | 3 / 3 |
| Ground spin | 8.223 rad/s | 17.631 rad/s | 20 rad/s |
| Spin anywhere | 9.424 rad/s | 19.896 rad/s | 30 rad/s |
| Slide within 15° | 0.474 m | 0.450 m | 0.5 m |
| Alternating poses / unsettled pieces | 0 / 0 | 0 / 0 | 0 / 0 |

The lowest recorded impact speeds were 0.313 m/s for the caravan and 0.303 m/s for the tower, above the 0.3 m/s recording threshold. The deepest hull contacts at release measured 0.905 mm and 1.006 mm respectively. At rest they measured 0.905 mm and 0.062 mm.

| Shipped track | SHA-256 of each bake |
| --- | --- |
| [case2.json](../../public/assets/tracks/case2.json) | `44753fbf016a1d87825674048a76133edc836123df66c0b36480704eda138120` |
| [case3.json](../../public/assets/tracks/case3.json) | `f4b2779ab999afaabecc6eae8de986d047425823011b87af8dbc8ce6eea52cc2` |

The settled tower meshes span X = −2.475 to 8.476 m and Z = −2.570 to 2.468 m. The beacon diorama manifest is pending in #25. The board-fit test reads its actual playable salt bounds as soon as the manifest is present. [Whole-film tests](../../tests/unit/fracture/film-caravan-beacon.test.ts) · [Clue and geometry tests](../../tests/unit/fracture/caravan-beacon.test.ts) · [Rebuild commands](../../tools/fracture/README.md#caravan-stop-and-beacon-tower)
