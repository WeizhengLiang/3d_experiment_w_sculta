# Case 1 fracture measurements

The track contains 1,800 samples at 60 Hz. The first release is frame 820. [Default camera, every ten frames and the final sample](case1-film.webp) · [Fastest shard, consecutive frames](case1-spin.webp) · [Fracture surfaces](break-faces.webp) · [Recorder changes and film review](../../tools/fracture/README.md#recorder-changes-and-the-checks-that-required-them)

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
| 843 | 1729 | wallBack-03 / wallBack-04 | 0.182 |
| 844 | 1729 | wallBack-03 / wallBack-04 | 0.182 |
| 846 | 1729 | wallBack-03 / wallBack-04 | 0.182 |
| 850 | 1729 | wallBack-03 / wallBack-04 | 0.182 |
| 852 | 1729 | mainBeam-01 / roof-01 | 0.229 |
| 854 | 1729 | mainBeam-01 / roof-01 | 0.316 |
| 856 | 1729 | mainBeam-01 / roof-01 | 0.371 |

## Rest penetration

Ground depth uses every rendered vertex. Piece and fixed-solid depths use the separating-axis test on each pair of convex parts. The build certifies that every rendered solid lies inside its hulls padded by 0.5 mm along each axis. Adding 1.733 mm to a pair depth bounds the two mesh surfaces. Zero in the table means the cooked hulls touch or are separated.

| Piece | Ground (mm) | Other piece (mm) | Neighbour | Fixed solid (mm) | Solid |
| --- | ---: | ---: | --- | ---: | --- |
| boltPlate-01 | 0.000 | 0.029 | lowerPin-02 | 0.000 | — |
| boltPlate-02 | 0.000 | 0.004 | keeperBolt-03 | 0.000 | — |
| keeperBolt-01 | 0.000 | 0.000 | — | 0.000 | — |
| keeperBolt-02 | 0.000 | 0.003 | keeperBolt-03 | 0.000 | — |
| keeperBolt-03 | 0.000 | 0.004 | boltPlate-02 | 0.000 | — |
| lowerPin-01 | 0.000 | 0.022 | boltPlate-01 | 0.000 | — |
| lowerPin-02 | 0.000 | 0.029 | boltPlate-01 | 0.000 | — |
| mainBeam-01 | 0.000 | 0.001 | postWest-02 | 0.000 | — |
| mainBeam-02 | 0.000 | 0.010 | postEast-02 | 0.466 | casing |
| mainBeam-03 | 0.000 | 0.000 | — | 0.000 | — |
| postEast-01 | 0.000 | 0.078 | postEast-02 | 0.000 | — |
| postEast-02 | 0.000 | 0.078 | postEast-01 | 0.000 | — |
| postWest-01 | 0.000 | 0.002 | postWest-02 | 0.000 | — |
| postWest-02 | 0.000 | 0.002 | postWest-01 | 0.000 | — |
| braceEast-01 | 0.000 | 0.000 | — | 0.000 | — |
| braceEast-02 | 0.000 | 0.004 | braceWest-02 | 0.000 | — |
| braceWest-01 | 0.000 | 0.000 | — | 0.000 | — |
| braceWest-02 | 0.000 | 0.004 | braceEast-02 | 0.000 | — |
| kingPost-01 | 0.000 | 0.000 | — | 0.000 | — |
| kingPost-02 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-01 | 0.000 | 0.000 | roof-01 | 0.000 | — |
| wallWest-02 | 0.000 | 0.000 | — | 0.000 | — |
| wallWest-03 | 0.000 | 0.000 | wallWest-01 | 0.000 | — |
| wallWest-04 | 0.000 | 0.000 | — | 0.000 | — |
| wallEast-01 | 0.000 | 0.017 | wallEast-03 | 0.000 | — |
| wallEast-02 | 0.000 | 0.067 | windowSill-02 | 0.000 | — |
| wallEast-03 | 0.000 | 0.018 | wallEast-04 | 0.000 | — |
| wallEast-04 | 0.000 | 0.064 | wallEast-02 | 0.000 | — |
| windowStile-01 | 0.000 | 0.135 | windowSill-02 | 0.000 | — |
| windowStile-02 | 0.000 | 0.027 | wallEast-04 | 0.000 | — |
| windowSill-01 | 0.000 | 0.185 | windowSill-02 | 0.000 | — |
| windowSill-02 | 0.000 | 0.185 | windowSill-01 | 0.000 | — |
| wallBack-01 | 0.000 | 0.098 | wallBack-03 | 0.000 | — |
| wallBack-02 | 0.000 | 0.061 | wallBack-04 | 0.000 | — |
| wallBack-03 | 0.000 | 0.107 | wallBack-04 | 0.000 | — |
| wallBack-04 | 0.000 | 0.107 | wallBack-03 | 0.000 | — |
| roof-01 | 0.000 | 0.000 | wallWest-01 | 0.000 | — |
| roof-02 | 0.000 | 0.001 | wallEast-02 | 0.000 | — |

## Roof and wheel

- roof-01 reached 0.000 mm of wheel penetration over its recorded samples.

- roof-02 reached 0.000 mm of wheel penetration over its recorded samples.

## Wind and release speed

| Piece | Storm drift (m) | Still-air drift (m) | Release speed excess (m/s) |
| --- | ---: | ---: | ---: |
| boltPlate-01 | 0.0906 | 0.3706 | -0.0800 |
| boltPlate-02 | -0.0111 | 0.6020 | -0.0797 |
| keeperBolt-01 | -0.0072 | 0.4206 | -0.0774 |
| keeperBolt-02 | -0.0740 | 0.6099 | -0.0773 |
| keeperBolt-03 | -0.0429 | 0.6432 | -0.0788 |
| lowerPin-01 | 0.1445 | 0.3021 | -0.0099 |
| lowerPin-02 | 0.1224 | 0.3302 | -0.0132 |
| mainBeam-01 | 0.9941 | 0.0022 | -0.0796 |
| mainBeam-02 | 1.1550 | 0.0022 | -0.0762 |
| mainBeam-03 | 1.4374 | 0.0022 | -0.0801 |
| postEast-01 | 0.0223 | -0.0004 | -0.0794 |
| postEast-02 | 0.0340 | -0.0006 | -0.0777 |
| postWest-01 | 0.9133 | 0.0021 | -0.0781 |
| postWest-02 | 1.8102 | 0.0018 | -0.0785 |
| braceEast-01 | 3.9723 | 0.1017 | -0.0383 |
| braceEast-02 | 0.4938 | -0.0969 | -0.0113 |
| braceWest-01 | 1.3686 | -0.1081 | -0.0736 |
| braceWest-02 | 1.3200 | 0.0956 | -0.0087 |
| kingPost-01 | -0.8342 | 0.0015 | -0.0753 |
| kingPost-02 | 1.6374 | -0.0053 | -0.0625 |
| wallWest-01 | 0.1027 | 0.0007 | -0.0716 |
| wallWest-02 | -0.3109 | -0.0008 | -0.0743 |
| wallWest-03 | 1.1093 | 0.0008 | -0.0705 |
| wallWest-04 | 3.0025 | -0.0007 | -0.0758 |
| wallEast-01 | 0.0274 | 0.0001 | -0.0743 |
| wallEast-02 | 0.0162 | 0.0003 | -0.0754 |
| wallEast-03 | 0.0343 | 0.0005 | -0.0597 |
| wallEast-04 | 0.0230 | 0.0006 | -0.0619 |
| windowStile-01 | 0.0254 | 0.0005 | -0.0681 |
| windowStile-02 | 0.0277 | 0.0007 | -0.0607 |
| windowSill-01 | 0.0263 | 0.0004 | -0.0716 |
| windowSill-02 | 0.0217 | 0.0005 | -0.0712 |
| wallBack-01 | 0.0065 | 0.0000 | -0.0707 |
| wallBack-02 | 0.0066 | 0.0001 | -0.0689 |
| wallBack-03 | 0.0060 | -0.0000 | -0.0691 |
| wallBack-04 | 0.0060 | 0.0000 | -0.0680 |
| roof-01 | -0.3370 | -0.4337 | -0.0313 |
| roof-02 | 2.2935 | 0.6528 | -0.0349 |

## Whole film

| Measurement | Maximum | Frame | Piece or pair |
| --- | ---: | ---: | --- |
| Rendered mesh below ground (mm) | 0.000 | — | — |
| Hull pair penetration (mm) | 1.096 | 974 | braceWest-01 / roof-01 |
| Consecutive ground frames over 5 mm | 0.000 | — | — |
| Consecutive pair frames over 5 mm | 0.000 | — | — |
| Angular speed touching ground (rad/s) | 9.199 | 998 | braceEast-01 |
| Angular speed between recorded poses (rad/s) | 18.066 | 1003 | braceEast-01 |
| Rapier angular speed at sample time (rad/s) | 19.388 | 903 | keeperBolt-01 |
| Travel on fixed surfaces within 15° (m) | 0.479 | 1449 | wallWest-04 |

0 alternating orientation sequences. 16 rest-to-motion transitions, 0 without a moving-piece strike. 0 pieces still moving at the end. The recorder emitted 273 impacts. Minimum closing speed was 0.301 m/s, maximum per pair in any 60 ticks was 3, and 0 were between resting bodies.

From the wind cutoff at frame 1000, the recorder emitted 67 impacts. The last impact was at frame 1375.

| Wake frame | Receiver | Speed (m/s) | Angular speed (rad/s) | Incoming piece | Intervening piece |
| ---: | --- | ---: | ---: | --- | --- |
| 904 | wallBack-01 | 0.030 | 0.010 | wallBack-03 | — |
| 904 | wallBack-03 | 0.031 | 0.010 | roof-01 | — |
| 926 | wallEast-01 | 0.020 | 0.005 | wallEast-03 | — |
| 926 | wallEast-02 | 0.028 | 0.005 | wallEast-04 | — |
| 926 | wallEast-03 | 0.023 | 0.006 | wallEast-01 | — |
| 926 | wallEast-04 | 0.031 | 0.006 | roof-02 | — |
| 926 | windowStile-01 | 0.026 | 0.007 | wallEast-04 | windowStile-02 |
| 926 | windowStile-02 | 0.027 | 0.007 | windowStile-01 | — |
| 926 | windowSill-01 | 0.023 | 0.006 | wallEast-01 | — |
| 926 | windowSill-02 | 0.027 | 0.004 | wallEast-02 | — |
| 926 | wallBack-02 | 0.036 | 0.017 | wallBack-01 | — |
| 926 | wallBack-04 | 0.035 | 0.014 | wallBack-02 | — |
| 1051 | braceWest-02 | 0.025 | 0.214 | kingPost-01 | — |
| 1062 | mainBeam-01 | 0.070 | 1.079 | roof-01 | — |
| 1062 | postWest-02 | 0.036 | 0.237 | mainBeam-01 | — |
| 1073 | postWest-01 | 0.026 | 0.064 | postWest-02 | — |

## Board and story measurements

- Game salt top at Y = 0 spans X ±8.094 m and Z ±6.329 m.
- Physics preview salt top at Y = 0 spans X ±6.868 m and Z ±5.355 m.
- Final mesh extents are X [-3.564, 5.087] m and Z [-2.229, 3.849] m.

The 3D distance runs from the plate centre to the nearest mesh edge on the perimeter of either roof sheet. The plan distance measures the projected outer outline on the board. The cover check clips each plate triangle against every roof triangle in plan and compares their heights across the shared footprint. First ground contact is the first sample with a rendered vertex within 2 mm of Y = 0. A dash means the sheet remained supported above the ground.

| Fact | Main (aae59af) | Rebake |
| --- | --- | --- |
| Beam downwind drift, pieces 01–03 (m) | 1.423, 1.214, 1.601 | 0.994, 1.155, 1.437 |
| Still-air beam drift (m) | 0.0006, 0.0007, 0.0032 | 0.0022, 0.0022, 0.0022 |
| Keeper bolt 03 X (post edge 2.065 m) | 3.378 | 1.877 |
| Plate 01 Z (post front 1.630 m) | 1.849 | 2.068 |
| First ground frame, plate 01 / roof 01 / roof 02 | 861 / 945 / 980 | 899 / 1076 / 993 |
| Closest physical roof edge to plate 01 (m) | 1.018 | 0.894 |
| Projected roof outline to plate 01 (m) | 0.982 | 0.552 |
| Plates under a roof | None | None |
| Named pieces | 38 | 38 |

## Bake hashes

- `bce5588b09e08760c63d10cf003ab468dbf11b155b1c1d71913f41780de31c2c` assets/bake/case1.json
- `fc6387904c831725849a1512a5d1bf9069d68bbd7437faea129d035020dc0cdb` public/assets/pieces/pump-house.glb
- `cb041ec69b38a06f83df56274f884cd78b3cf7739a70d3eb1f5f2053875e3188` public/assets/tracks/case1.json
