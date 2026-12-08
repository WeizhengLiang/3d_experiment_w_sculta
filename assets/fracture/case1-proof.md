# Case 1 fracture measurements

The track contains 1,800 samples at 60 Hz. The first release is frame 820. [Default camera, every ten frames and the final sample](case1-film.webp) · [Fracture surfaces](break-faces.webp)

The collision world includes 13 intact pump-house solids and 13 surrounding diorama models, including the cistern, salt windrow and figures.

On main, the two low main-beam meshes extended about 210 mm below the floor. On the first hull-fitting commit (3b28f8e), the whole-film scan measured 31.793 mm below ground and 43.850 mm between hulls. Checking surrounding models also exposed a 742.946 mm intersection with the cistern in a recording made with only the pump-house colliders.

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
| mainBeam-01 | 41 | 0.14542337 | 0.14542338 | 100.00% |
| mainBeam-02 | 74 | 0.16557335 | 0.16556628 | 100.00% |
| mainBeam-03 | 37 | 0.13586301 | 0.13585813 | 100.00% |
| postEast-01 | 41 | 0.09279355 | 0.09279354 | 100.00% |
| postEast-02 | 35 | 0.08067331 | 0.08067070 | 100.00% |
| postWest-01 | 43 | 0.09279355 | 0.09279351 | 100.00% |
| postWest-02 | 35 | 0.08077237 | 0.08076977 | 100.00% |
| braceEast-01 | 43 | 0.01060772 | 0.01060782 | 100.00% |
| braceEast-02 | 31 | 0.01612195 | 0.01612206 | 100.00% |
| braceWest-01 | 44 | 0.01060774 | 0.01060780 | 100.00% |
| braceWest-02 | 34 | 0.01612197 | 0.01612207 | 100.00% |
| kingPost-01 | 44 | 0.00842277 | 0.00842283 | 100.00% |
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
| roof-01 | 38 | 1.32937418 | 1.32937372 | 100.00% |
| roof-02 | 50 | 1.27827175 | 1.27826991 | 100.00% |

## Release contacts

| Frame | Body pairs including ground and fixed solids | Deepest pair | Depth (mm) |
| ---: | ---: | --- | ---: |
| 820 | 1729 | wallBack-03 / wallBack-04 | 0.182 |
| 843 | 1729 | boltPlate-01 / postEast-02 | 1.166 |
| 844 | 1729 | boltPlate-01 / postEast-02 | 1.224 |
| 846 | 1729 | mainBeam-01 / roof-01 | 1.380 |
| 850 | 1729 | postWest-01 / plinth | 1.394 |
| 852 | 1729 | mainBeam-01 / roof-01 | 1.380 |
| 854 | 1729 | wallWest-01 / wallWest-03 | 1.416 |
| 856 | 1729 | boltPlate-02 / roof-02 | 1.497 |

## Rest penetration

Ground depth uses every rendered vertex. Piece and fixed-solid depths use the separating-axis test on each pair of convex parts. The build certifies that every rendered solid lies inside its hulls padded by 0.5 mm along each axis. Adding 1.733 mm to a pair depth bounds the two mesh surfaces. Zero in the table means the cooked hulls touch or are separated.

| Piece | Ground (mm) | Other piece (mm) | Neighbour | Fixed solid (mm) | Solid |
| --- | ---: | ---: | --- | ---: | --- |
| boltPlate-01 | 0.000 | 0.000 | — | 0.000 | — |
| boltPlate-02 | 0.000 | 0.097 | keeperBolt-03 | 0.000 | — |
| keeperBolt-01 | 0.000 | 0.000 | — | 0.000 | — |
| keeperBolt-02 | 0.000 | 0.339 | keeperBolt-03 | 0.000 | — |
| keeperBolt-03 | 0.000 | 0.339 | keeperBolt-02 | 0.000 | — |
| lowerPin-01 | 0.000 | 0.000 | — | 0.000 | — |
| lowerPin-02 | 0.000 | 0.000 | — | 0.000 | — |
| mainBeam-01 | 0.000 | 0.000 | — | 0.000 | — |
| mainBeam-02 | 0.000 | 0.000 | — | 0.000 | — |
| mainBeam-03 | 0.000 | 0.000 | — | 0.000 | — |
| postEast-01 | 0.000 | 0.000 | — | 0.000 | — |
| postEast-02 | 0.000 | 0.000 | — | 0.000 | — |
| postWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| postWest-02 | 0.000 | 0.000 | — | 0.000 | — |
| braceEast-01 | 0.000 | 0.000 | — | 0.000 | — |
| braceEast-02 | 0.000 | 0.000 | — | 0.000 | — |
| braceWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| braceWest-02 | 0.000 | 0.000 | — | 0.000 | — |
| kingPost-01 | 0.000 | 0.000 | — | 0.000 | — |
| kingPost-02 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-02 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-03 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-04 | 0.000 | 0.000 | — | 0.000 | — |
| wallEast-01 | 0.000 | 0.342 | windowSill-01 | 0.000 | — |
| wallEast-02 | 0.000 | 0.628 | windowSill-02 | 0.000 | — |
| wallEast-03 | 0.000 | 0.000 | — | 0.000 | — |
| wallEast-04 | 0.000 | 0.680 | windowStile-02 | 0.000 | — |
| windowStile-01 | 0.000 | 0.328 | windowSill-02 | 0.000 | — |
| windowStile-02 | 0.000 | 0.680 | wallEast-04 | 0.000 | — |
| windowSill-01 | 0.000 | 0.342 | wallEast-01 | 0.000 | — |
| windowSill-02 | 0.000 | 0.628 | wallEast-02 | 0.000 | — |
| wallBack-01 | 0.000 | 0.385 | wallBack-02 | 0.000 | — |
| wallBack-02 | 0.000 | 1.679 | wallBack-04 | 0.000 | — |
| wallBack-03 | 0.000 | 0.510 | wallBack-04 | 0.000 | — |
| wallBack-04 | 0.000 | 1.679 | wallBack-02 | 0.000 | — |
| roof-01 | 0.000 | 0.000 | — | 0.000 | — |
| roof-02 | 0.000 | 0.000 | — | 0.000 | — |

## Roof and wheel

- roof-01 reached 0.000 mm of wheel penetration over its recorded samples.

- roof-02 reached 0.000 mm of wheel penetration over its recorded samples.

## Wind and release speed

| Piece | Storm drift (m) | Still-air drift (m) | Release speed excess (m/s) |
| --- | ---: | ---: | ---: |
| boltPlate-01 | 1.9953 | -0.2423 | -0.0536 |
| boltPlate-02 | 2.3978 | -0.0578 | -0.0573 |
| keeperBolt-01 | 2.4001 | -0.1161 | 0.0017 |
| keeperBolt-02 | 2.3806 | -0.0844 | -0.0121 |
| keeperBolt-03 | 2.3787 | -0.1016 | -0.0310 |
| lowerPin-01 | 1.9862 | -0.2317 | 0.1331 |
| lowerPin-02 | 1.9465 | -0.1595 | 0.1208 |
| mainBeam-01 | 3.0166 | 0.0054 | -0.0225 |
| mainBeam-02 | 3.2347 | 0.0059 | -0.0376 |
| mainBeam-03 | 3.5188 | 0.0067 | -0.0669 |
| postEast-01 | 1.0460 | -0.0109 | -0.0076 |
| postEast-02 | 2.2897 | -0.0165 | -0.0360 |
| postWest-01 | 1.1339 | 0.0098 | 0.0844 |
| postWest-02 | 2.4481 | 0.0086 | -0.0077 |
| braceEast-01 | 2.3932 | 0.0412 | 0.0381 |
| braceEast-02 | 1.7869 | -0.1249 | -0.0281 |
| braceWest-01 | 2.0010 | -0.0625 | -0.0640 |
| braceWest-02 | 3.3840 | 0.1002 | 0.3606 |
| kingPost-01 | 3.6674 | -0.0108 | -0.0547 |
| kingPost-02 | 4.0855 | -0.0066 | 0.2157 |
| wallWest-01 | 0.0698 | -0.0030 | 0.0242 |
| wallWest-02 | 0.4323 | -0.0078 | -0.0237 |
| wallWest-03 | 1.5219 | -0.0116 | 0.0009 |
| wallWest-04 | 1.7798 | -0.0170 | -0.0342 |
| wallEast-01 | 1.6761 | 0.0009 | -0.0524 |
| wallEast-02 | 1.7785 | 0.0018 | -0.0706 |
| wallEast-03 | 1.6820 | 0.0020 | -0.0390 |
| wallEast-04 | 1.7842 | 0.0028 | -0.0409 |
| windowStile-01 | 1.7363 | 0.0019 | -0.0489 |
| windowStile-02 | 1.7385 | 0.0026 | -0.0212 |
| windowSill-01 | 1.7146 | 0.0016 | -0.0652 |
| windowSill-02 | 1.7560 | 0.0020 | -0.0558 |
| wallBack-01 | 1.8293 | -0.0010 | 0.2804 |
| wallBack-02 | 1.8257 | 0.0002 | 0.1806 |
| wallBack-03 | 1.8309 | -0.0002 | 0.3105 |
| wallBack-04 | 1.8270 | 0.0007 | 0.2381 |
| roof-01 | 2.6167 | 0.0083 | 0.0128 |
| roof-02 | 1.8926 | 0.0089 | 0.0204 |

## Whole film

| Measurement | Maximum | Frame | Piece or pair |
| --- | ---: | ---: | --- |
| Rendered mesh below ground (mm) | 2.126 | 939 | braceWest-02 |
| Hull pair penetration (mm) | 2.472 | 877 | boltPlate-02 / keeperBolt-03 |
| Consecutive ground frames over 5 mm | 0.000 | — | — |
| Consecutive pair frames over 5 mm | 0.000 | — | — |
| Angular speed touching ground (rad/s) | 18.843 | 942 | braceEast-01 |

2 rest-to-motion transitions, 0 without a moving-piece strike. 0 pieces still moving at the end. The recorder emitted 172 impacts. Minimum closing speed was 0.301 m/s, maximum per pair in any 60 ticks was 3, and 0 were between resting bodies.

| Wake frame | Receiver | Speed (m/s) | Angular speed (rad/s) | Incoming piece | Intervening piece |
| ---: | --- | ---: | ---: | --- | --- |
| 1070 | wallWest-04 | 0.294 | 0.386 | wallWest-03 | — |
| 1071 | wallWest-02 | 0.038 | 0.048 | wallWest-03 | — |

## Board and story measurements

- Game salt top at Y = 0 spans X ±8.094 m and Z ±6.329 m.
- Physics preview salt top at Y = 0 spans X ±6.868 m and Z ±5.355 m.
- Final mesh extents are X [-2.618, 5.781] m and Z [-2.257, 4.098] m.

The 3D distance runs from the plate centre to the nearest mesh edge on the perimeter of either roof sheet. The plan distance measures the projected outer outline on the board. The cover check clips each plate triangle against every roof triangle in plan and compares their heights across the shared footprint. First ground contact is the first sample with a rendered vertex within 2 mm of Y = 0. A dash means the sheet remained supported above the ground.

| Fact | Main (aae59af) | Rebake |
| --- | --- | --- |
| Beam downwind drift, pieces 01–03 (m) | 1.423, 1.214, 1.601 | 3.017, 3.235, 3.519 |
| Still-air beam drift (m) | 0.0006, 0.0007, 0.0032 | 0.0054, 0.0059, 0.0067 |
| Keeper bolt 03 X (post edge 2.065 m) | 3.378 | 4.299 |
| Plate 01 Z (post front 1.630 m) | 1.849 | 2.166 |
| First ground frame, plate 01 / roof 01 / roof 02 | 861 / 945 / 980 | 932 / — / 976 |
| Closest physical roof edge to plate 01 (m) | 1.018 | 1.295 |
| Projected roof outline to plate 01 (m) | 0.982 | 0.228 |
| Plates under a roof | None | None |
| Named pieces | 38 | 38 |

## Bake hashes

- `bce5588b09e08760c63d10cf003ab468dbf11b155b1c1d71913f41780de31c2c` assets/bake/case1.json
- `fc6387904c831725849a1512a5d1bf9069d68bbd7437faea129d035020dc0cdb` public/assets/pieces/pump-house.glb
- `ad451708cfb891efd3a98164377c018a79e5cdcaab86145aa8e326db8d5b9844` public/assets/tracks/case1.json
