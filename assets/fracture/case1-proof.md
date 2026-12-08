# Case 1 fracture measurements

The final 60 Hz sample uses the authored shard meshes. The ground plane is at Y = 0. [Assembled and settled pump house](pump-house.webp) · [Individual members](members.webp)

**1 of 8 clue pieces rest inside their required footprints.** [Measured endpoints and limits](#clue-footprints)

## Volume

Mesh volume is the signed tetrahedron sum over the triangles in the shipped GLB. Collider volume sums the cooked Rapier convex hulls on each rigid body. The BSP partition gives those hulls disjoint cells. Volumes are cubic metres.

| Piece | Hulls | Mesh (m³) | Collider (m³) | Collider / mesh |
| --- | ---: | ---: | ---: | ---: |
| boltPlate-01 | 56 | 0.00472179 | 0.00472154 | 99.99% |
| boltPlate-02 | 47 | 0.00426253 | 0.00426248 | 100.00% |
| keeperBolt-01 | 50 | 0.00044350 | 0.00044334 | 99.96% |
| keeperBolt-02 | 43 | 0.00044618 | 0.00044617 | 100.00% |
| keeperBolt-03 | 43 | 0.00031069 | 0.00031065 | 99.99% |
| lowerPin-01 | 33 | 0.00019470 | 0.00019470 | 100.00% |
| lowerPin-02 | 28 | 0.00019865 | 0.00019865 | 100.00% |
| mainBeam-01 | 69 | 0.13766219 | 0.13766218 | 100.00% |
| mainBeam-02 | 89 | 0.16199171 | 0.16198466 | 100.00% |
| mainBeam-03 | 71 | 0.12813282 | 0.12812815 | 100.00% |
| postEast-01 | 41 | 0.09279355 | 0.09279354 | 100.00% |
| postEast-02 | 33 | 0.08794816 | 0.08794557 | 100.00% |
| postWest-01 | 43 | 0.09279355 | 0.09279351 | 100.00% |
| postWest-02 | 34 | 0.08808434 | 0.08808174 | 100.00% |
| braceEast-01 | 31 | 0.01680285 | 0.01680298 | 100.00% |
| braceEast-02 | 31 | 0.01686460 | 0.01686472 | 100.00% |
| braceWest-01 | 33 | 0.01680282 | 0.01680294 | 100.00% |
| braceWest-02 | 34 | 0.01686458 | 0.01686471 | 100.00% |
| kingPost-01 | 33 | 0.01200441 | 0.01200447 | 100.00% |
| kingPost-02 | 34 | 0.01207619 | 0.01207619 | 100.00% |
| wallWest-01 | 82 | 0.40050618 | 0.40050611 | 100.00% |
| wallWest-02 | 88 | 0.42503218 | 0.42502003 | 100.00% |
| wallWest-03 | 80 | 0.40275052 | 0.40275056 | 100.00% |
| wallWest-04 | 81 | 0.43190535 | 0.43188941 | 100.00% |
| wallEast-01 | 101 | 0.38480862 | 0.38480847 | 100.00% |
| wallEast-02 | 119 | 0.40423784 | 0.40423794 | 100.00% |
| wallEast-03 | 59 | 0.32913571 | 0.32913565 | 100.00% |
| wallEast-04 | 72 | 0.33060611 | 0.33060612 | 100.00% |
| windowStile-01 | 38 | 0.00437437 | 0.00437437 | 100.00% |
| windowStile-02 | 32 | 0.00439394 | 0.00439394 | 100.00% |
| windowSill-01 | 50 | 0.02009727 | 0.02009727 | 100.00% |
| windowSill-02 | 48 | 0.02014371 | 0.02014310 | 100.00% |
| wallBack-01 | 74 | 0.54034995 | 0.54034976 | 100.00% |
| wallBack-02 | 72 | 0.54125071 | 0.54124227 | 100.00% |
| wallBack-03 | 68 | 0.54802453 | 0.54797851 | 99.99% |
| wallBack-04 | 76 | 0.54923582 | 0.54920413 | 99.99% |
| roof-01 | 61 | 1.32288539 | 1.32288503 | 100.00% |
| roof-02 | 74 | 1.27178924 | 1.27178754 | 100.00% |

## Release contacts

| Frame | Body pairs including ground and fixed solids | Deepest pair | Depth (mm) |
| ---: | ---: | --- | ---: |
| 820 | 1235 | wallBack-03 / wallBack-04 | 0.182 |
| 835 | 1235 | keeperBolt-02 / keeperBolt-03 | 0.790 |
| 836 | 1235 | keeperBolt-02 / keeperBolt-03 | 0.811 |

## Rest penetration

Ground depth uses every rendered vertex. Piece and fixed-solid depths use the separating-axis test on each pair of convex parts. The build certifies that every rendered solid lies inside its hulls padded by 0.5 mm along each axis. Adding 1.733 mm to a pair depth bounds the two mesh surfaces. Zero in the table means the cooked hulls touch or are separated.

| Piece | Ground (mm) | Other piece (mm) | Neighbour | Fixed solid (mm) | Solid |
| --- | ---: | ---: | --- | ---: | --- |
| boltPlate-01 | 0.032 | 0.017 | postEast-01 | 0.000 | — |
| boltPlate-02 | 0.000 | 0.071 | mainBeam-02 | 0.000 | — |
| keeperBolt-01 | 0.086 | 0.000 | — | 0.000 | — |
| keeperBolt-02 | 0.000 | 0.000 | boltPlate-02 | 0.000 | — |
| keeperBolt-03 | 0.396 | 0.284 | postEast-01 | 0.000 | — |
| lowerPin-01 | 0.015 | 0.000 | — | 0.000 | — |
| lowerPin-02 | 0.025 | 0.000 | — | 0.000 | — |
| mainBeam-01 | 0.000 | 0.861 | postWest-02 | 0.000 | — |
| mainBeam-02 | 0.000 | 0.273 | kingPost-01 | 0.000 | — |
| mainBeam-03 | 0.000 | 0.400 | braceEast-01 | 0.000 | — |
| postEast-01 | 0.065 | 0.284 | keeperBolt-03 | 0.000 | — |
| postEast-02 | 0.000 | 0.273 | wallEast-01 | 0.000 | — |
| postWest-01 | 0.079 | 0.000 | — | 0.000 | — |
| postWest-02 | 0.000 | 0.861 | mainBeam-01 | 0.238 | pedestal |
| braceEast-01 | 0.000 | 0.400 | mainBeam-03 | 0.000 | — |
| braceEast-02 | 0.000 | 0.000 | — | 0.000 | — |
| braceWest-01 | 0.000 | 0.161 | mainBeam-01 | 0.000 | — |
| braceWest-02 | 0.048 | 0.000 | — | 0.092 | plinth |
| kingPost-01 | 0.000 | 0.273 | mainBeam-02 | 0.000 | — |
| kingPost-02 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-01 | 0.000 | 0.000 | — | 0.117 | plinth |
| wallWest-02 | 0.000 | 0.000 | — | 0.017 | plinth |
| wallWest-03 | 0.000 | 0.181 | wallEast-02 | 0.054 | plinth |
| wallWest-04 | 0.000 | 0.000 | — | 0.015 | plinth |
| wallEast-01 | 0.000 | 1.110 | windowSill-01 | 0.000 | — |
| wallEast-02 | 0.000 | 0.983 | windowSill-02 | 0.000 | — |
| wallEast-03 | 0.000 | 0.395 | mainBeam-03 | 0.000 | — |
| wallEast-04 | 0.020 | 0.000 | — | 0.000 | — |
| windowStile-01 | 0.269 | 0.000 | — | 0.000 | — |
| windowStile-02 | 0.059 | 0.000 | — | 0.000 | — |
| windowSill-01 | 0.000 | 1.110 | wallEast-01 | 0.000 | — |
| windowSill-02 | 0.000 | 0.983 | wallEast-02 | 0.000 | — |
| wallBack-01 | 0.052 | 0.000 | — | 0.000 | — |
| wallBack-02 | 0.000 | 0.218 | wallBack-03 | 0.000 | — |
| wallBack-03 | 0.000 | 0.218 | wallBack-02 | 0.000 | — |
| wallBack-04 | 0.000 | 0.207 | roof-01 | 0.000 | — |
| roof-01 | 0.000 | 0.207 | wallBack-04 | 0.000 | — |
| roof-02 | 0.000 | 0.153 | roof-01 | 0.000 | — |

## Roof and wheel

- roof-01 reached 0.000 mm of wheel penetration over its recorded samples.

- roof-02 reached 0.000 mm of wheel penetration over its recorded samples.

## Wind and release speed

| Piece | Storm drift (m) | Still-air drift (m) | Release speed excess (m/s) |
| --- | ---: | ---: | ---: |
| boltPlate-01 | 0.5439 | 0.4652 | -0.0814 |
| boltPlate-02 | 1.2071 | -0.3401 | -0.0807 |
| keeperBolt-01 | 0.4940 | -0.6516 | -0.0752 |
| keeperBolt-02 | 1.0689 | -1.5569 | -0.0754 |
| keeperBolt-03 | 0.9185 | -0.4748 | -0.0773 |
| lowerPin-01 | 0.8039 | -0.4497 | -0.0070 |
| lowerPin-02 | 0.7722 | -0.3531 | -0.0065 |
| mainBeam-01 | 2.5101 | 0.0033 | -0.0816 |
| mainBeam-02 | 2.5733 | 0.0073 | -0.0814 |
| mainBeam-03 | 2.4070 | 0.0117 | -0.0816 |
| postEast-01 | 1.1669 | 0.0049 | -0.0666 |
| postEast-02 | 2.3001 | 0.0110 | -0.0401 |
| postWest-01 | 1.6802 | -0.0011 | -0.0438 |
| postWest-02 | 2.1510 | 0.0010 | -0.0338 |
| braceEast-01 | 2.5284 | 0.0122 | -0.0191 |
| braceEast-02 | 2.8805 | 0.0115 | -0.0279 |
| braceWest-01 | 2.5920 | 0.0004 | -0.0247 |
| braceWest-02 | 2.8535 | 0.0008 | -0.0227 |
| kingPost-01 | 2.6843 | 0.0066 | -0.0248 |
| kingPost-02 | 3.0971 | 0.0057 | -0.0303 |
| wallWest-01 | -0.0363 | -0.0037 | -0.0577 |
| wallWest-02 | 0.5340 | -0.0052 | -0.0343 |
| wallWest-03 | 3.9918 | -0.0020 | -0.0423 |
| wallWest-04 | 2.2716 | -0.0050 | -0.0506 |
| wallEast-01 | 1.3780 | 0.0085 | -0.0621 |
| wallEast-02 | 1.2603 | 0.0049 | -0.0468 |
| wallEast-03 | 3.0054 | 0.0116 | -0.0370 |
| wallEast-04 | 3.2911 | 0.0062 | -0.0227 |
| windowStile-01 | 1.9690 | 0.0063 | -0.0442 |
| windowStile-02 | 3.2653 | 0.0078 | -0.0369 |
| windowSill-01 | 1.7746 | 0.0062 | -0.0519 |
| windowSill-02 | 1.7283 | 0.0047 | -0.0471 |
| wallBack-01 | 3.1588 | -0.0015 | -0.0461 |
| wallBack-02 | 2.7331 | 0.0022 | -0.0145 |
| wallBack-03 | 5.0363 | -0.0046 | -0.0252 |
| wallBack-04 | 5.9808 | 0.0023 | -0.0160 |
| roof-01 | 6.4531 | -0.0183 | -0.0064 |
| roof-02 | 4.7104 | 0.0286 | 0.0018 |

## Clue footprints

The test also requires each piece centre to rest at a height of at least 0 m and below 0.85 m.

| Piece | Final X (m) | Required X (m) | Final Z (m) | Required Z (m) | Height (m) | In footprint |
| --- | ---: | --- | ---: | --- | ---: | --- |
| boltPlate-01 | 2.474 | 2.2 to 2.8 | 1.753 | 1.7 to 2.3 | 0.033 | Yes |
| boltPlate-02 | 3.137 | 2.3 to 2.9 | 1.698 | 1 to 1.5 | 0.089 | No |
| keeperBolt-01 | 2.397 | 2.6 to 3.3 | 2.876 | 1.9 to 2.5 | 0.026 | No |
| keeperBolt-02 | 3.031 | 3 to 3.8 | 1.707 | 2 to 2.8 | 0.048 | No |
| keeperBolt-03 | 2.839 | 3 to 3.8 | 1.813 | 2.1 to 2.8 | 0.050 | No |
| mainBeam-01 | 1.037 | -0.6 to 0.4 | 1.286 | 1.7 to 2.4 | 1.245 | No |
| mainBeam-02 | 2.631 | 0.9 to 1.6 | 1.476 | 1.3 to 1.9 | 0.408 | No |
| mainBeam-03 | 3.927 | 2.8 to 3.6 | 0.176 | 1.7 to 2.4 | 0.562 | No |

## Bake hashes

- `864d054bc30d21b04eebb88ed934a2d5afc7d8516f2eb7b1433be5ecb277db2e` assets/bake/case1.json
- `c33384ae3e6c85aef22501054ad176d1f1cd6c04a82b46c721c724d3c08b2cfb` public/assets/pieces/pump-house.glb
- `efae780cbd88220bca4f04b173f4c76439bf1471ba10ca718d221d6430aef861` public/assets/tracks/case1.json
