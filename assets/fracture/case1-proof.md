# Case 1 fracture measurements

The final 60 Hz sample uses the authored shard meshes. The ground plane is at Y = 0. [Assembled and settled pump house](pump-house.webp) · [Individual members](members.webp)

**8 of 8 clue pieces rest inside their required footprints.** [Measured endpoints and limits](#clue-footprints)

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
| 835 | 1235 | keeperBolt-02 / keeperBolt-03 | 1.060 |
| 836 | 1235 | keeperBolt-02 / keeperBolt-03 | 1.010 |

## Rest penetration

Ground depth uses every rendered vertex. Piece and fixed-solid depths use the separating-axis test on each pair of convex parts. The build certifies that every rendered solid lies inside its hulls padded by 0.5 mm along each axis. Adding 1.733 mm to a pair depth bounds the two mesh surfaces. Zero in the table means the cooked hulls touch or are separated.

| Piece | Ground (mm) | Other piece (mm) | Neighbour | Fixed solid (mm) | Solid |
| --- | ---: | ---: | --- | ---: | --- |
| boltPlate-01 | 0.012 | 0.000 | — | 0.000 | — |
| boltPlate-02 | 0.022 | 0.003 | mainBeam-03 | 0.000 | — |
| keeperBolt-01 | 0.035 | 0.000 | — | 0.000 | — |
| keeperBolt-02 | 0.026 | 0.000 | — | 0.000 | — |
| keeperBolt-03 | 0.077 | 0.000 | — | 0.000 | — |
| lowerPin-01 | 0.014 | 0.000 | — | 0.000 | — |
| lowerPin-02 | 0.014 | 0.000 | — | 0.000 | — |
| mainBeam-01 | 0.074 | 0.078 | braceWest-01 | 0.011 | plinth |
| mainBeam-02 | 0.000 | 0.110 | roof-01 | 0.000 | — |
| mainBeam-03 | 0.004 | 0.097 | braceEast-01 | 0.000 | — |
| postEast-01 | 0.189 | 0.000 | — | 0.000 | — |
| postEast-02 | 0.143 | 0.000 | — | 0.000 | — |
| postWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| postWest-02 | 0.088 | 0.000 | — | 0.000 | — |
| braceEast-01 | 0.000 | 0.097 | mainBeam-03 | 0.000 | — |
| braceEast-02 | 0.129 | 0.000 | — | 0.000 | — |
| braceWest-01 | 0.000 | 0.078 | mainBeam-01 | 0.000 | — |
| braceWest-02 | 0.072 | 0.000 | — | 0.000 | — |
| kingPost-01 | 0.000 | 0.000 | — | 0.200 | pedestal |
| kingPost-02 | 0.000 | 0.000 | — | 0.230 | plinth |
| wallWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-02 | 0.000 | 0.000 | — | 0.034 | plinth |
| wallWest-03 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-04 | 0.000 | 0.000 | — | 0.000 | — |
| wallEast-01 | 0.142 | 0.353 | windowSill-01 | 0.000 | — |
| wallEast-02 | 0.051 | 0.943 | windowSill-02 | 0.000 | — |
| wallEast-03 | 0.090 | 0.062 | wallEast-01 | 0.000 | — |
| wallEast-04 | 0.016 | 0.000 | — | 0.000 | — |
| windowStile-01 | 0.043 | 0.000 | — | 0.000 | — |
| windowStile-02 | 0.089 | 0.000 | — | 0.000 | — |
| windowSill-01 | 0.129 | 0.353 | wallEast-01 | 0.000 | — |
| windowSill-02 | 0.000 | 0.943 | wallEast-02 | 0.000 | — |
| wallBack-01 | 0.068 | 0.000 | — | 0.000 | — |
| wallBack-02 | 0.043 | 0.022 | roof-01 | 0.000 | — |
| wallBack-03 | 0.000 | 0.000 | — | 0.173 | plinth |
| wallBack-04 | 0.000 | 0.015 | wallEast-01 | 0.054 | plinth |
| roof-01 | 0.018 | 0.110 | mainBeam-02 | 0.023 | casing |
| roof-02 | 0.159 | 0.000 | — | 0.000 | — |

## Roof and wheel

- roof-01 reached 0.000 mm of wheel penetration over its recorded samples.

- roof-02 reached 0.000 mm of wheel penetration over its recorded samples.

## Wind and release speed

| Piece | Storm drift (m) | Still-air drift (m) | Release speed excess (m/s) |
| --- | ---: | ---: | ---: |
| boltPlate-01 | 0.2727 | 0.7918 | -0.0812 |
| boltPlate-02 | 0.7760 | -1.9122 | -0.0799 |
| keeperBolt-01 | 1.0193 | -1.5500 | -0.0644 |
| keeperBolt-02 | 1.4692 | -1.4512 | -0.0583 |
| keeperBolt-03 | 1.3949 | -1.5358 | -0.0687 |
| lowerPin-01 | 0.4447 | 0.3527 | 0.0440 |
| lowerPin-02 | 0.3793 | 0.7522 | 0.0517 |
| mainBeam-01 | 1.0425 | 0.0038 | -0.0813 |
| mainBeam-02 | 1.4333 | 0.0042 | -0.0798 |
| mainBeam-03 | 1.8455 | 0.0059 | -0.0811 |
| postEast-01 | 0.7039 | -0.0084 | -0.0689 |
| postEast-02 | 3.5081 | 0.0008 | -0.0339 |
| postWest-01 | 0.9564 | 0.0044 | 0.0160 |
| postWest-02 | 1.8061 | 0.0034 | -0.0006 |
| braceEast-01 | 1.7425 | 0.0047 | -0.0132 |
| braceEast-02 | 1.2989 | 0.0022 | -0.0160 |
| braceWest-01 | 0.9531 | 0.0045 | -0.0023 |
| braceWest-02 | 3.7811 | 0.0054 | 0.0093 |
| kingPost-01 | 1.3328 | 0.0044 | -0.0075 |
| kingPost-02 | 1.4259 | 0.0043 | -0.0162 |
| wallWest-01 | 0.6765 | -0.0024 | -0.0631 |
| wallWest-02 | 0.9517 | -0.0067 | -0.0364 |
| wallWest-03 | 1.9388 | -0.0019 | -0.0534 |
| wallWest-04 | 1.8972 | -0.0085 | -0.0438 |
| wallEast-01 | 1.5444 | 0.0028 | -0.0699 |
| wallEast-02 | 1.5875 | 0.0056 | -0.0543 |
| wallEast-03 | 2.8387 | 0.0060 | -0.0377 |
| wallEast-04 | 3.0416 | 0.0066 | -0.0271 |
| windowStile-01 | 2.3450 | 0.0040 | -0.0575 |
| windowStile-02 | 1.6388 | 0.0059 | -0.0429 |
| windowSill-01 | 1.9597 | 0.0032 | -0.0686 |
| windowSill-02 | 1.9775 | 0.0044 | -0.0568 |
| wallBack-01 | 0.8107 | -0.0002 | -0.0379 |
| wallBack-02 | 1.6366 | 0.0043 | -0.0333 |
| wallBack-03 | 1.6777 | -0.0026 | -0.0262 |
| wallBack-04 | 1.5857 | 0.0040 | -0.0155 |
| roof-01 | 3.1336 | 0.0032 | -0.0124 |
| roof-02 | 4.7823 | 0.0097 | -0.0038 |

## Clue footprints

The test also requires each piece centre to rest at a height of at least 0 m and below 0.85 m.

| Piece | Final X (m) | Required X (m) | Final Z (m) | Required Z (m) | Height (m) | In footprint |
| --- | ---: | --- | ---: | --- | ---: | --- |
| boltPlate-01 | 2.203 | 2.2 to 2.8 | 2.271 | 1.7 to 2.3 | 0.033 | Yes |
| boltPlate-02 | 2.706 | 2.3 to 2.9 | 1.393 | 1 to 1.5 | 0.074 | Yes |
| keeperBolt-01 | 2.922 | 2.6 to 3.3 | 2.182 | 1.9 to 2.5 | 0.030 | Yes |
| keeperBolt-02 | 3.431 | 3 to 3.8 | 2.213 | 2 to 2.8 | 0.040 | Yes |
| keeperBolt-03 | 3.315 | 3 to 3.8 | 2.162 | 2.1 to 2.8 | 0.017 | Yes |
| mainBeam-01 | -0.431 | -0.6 to 0.4 | 2.332 | 1.7 to 2.4 | 0.281 | Yes |
| mainBeam-02 | 1.491 | 0.9 to 1.6 | 1.882 | 1.3 to 1.9 | 0.828 | Yes |
| mainBeam-03 | 3.365 | 2.8 to 3.6 | 1.787 | 1.7 to 2.4 | 0.160 | Yes |

## Bake hashes

- `864d054bc30d21b04eebb88ed934a2d5afc7d8516f2eb7b1433be5ecb277db2e` assets/bake/case1.json
- `c33384ae3e6c85aef22501054ad176d1f1cd6c04a82b46c721c724d3c08b2cfb` public/assets/pieces/pump-house.glb
- `7f9e8a364c1af2340818c44ebe1d8cd115689db7737ac9c5abe1ca5a5f64de12` public/assets/tracks/case1.json
