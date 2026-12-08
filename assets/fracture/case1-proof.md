# Case 1 fracture measurements

Seven regression tests failed against the previous shipped assets (58fb122) and passed against the corrected bake. Both use the pump-house wind direction [+1, 0, 0] and 60 Hz samples. The close-ups use the same camera, lighting and crop for both revisions. [Before and after break faces](break-faces.webp) · [All members](members.webp) · [Recorded landing](pump-house.webp)

## Release contacts

Each row uses every Rapier cuboid and the ground half-space at that absolute track frame. Pieces still attached to the house use their initial pose. Previously released pieces use their recorded pose at that tick. Values are the deepest penetration across all pairs in millimetres. The limit is 2 mm.

| Frame | Before release | Before max (mm) | Deepest pair before | After release | After max (mm) |
| ---: | --- | ---: | --- | --- | ---: |
| 810 | boltPlate, keeperBolt | 292.418 | wallEast-01 / windowSill-01 | — | — |
| 813 | lowerPin | 292.418 | wallEast-01 / windowSill-01 | — | — |
| 820 | — | — | — | boltPlate, keeperBolt | 0.000 |
| 840 | postEast | 292.418 | wallEast-01 / windowSill-01 | — | — |
| 843 | mainBeam | 292.418 | wallEast-01 / windowSill-01 | mainBeam | 0.000 |
| 844 | postWest | 292.418 | wallEast-01 / windowSill-01 | lowerPin, postEast, postWest | 0.000 |
| 846 | braceEast, braceWest, kingPost | 292.418 | wallEast-01 / windowSill-01 | braceEast, braceWest, kingPost | 0.000 |
| 850 | — | — | — | wallWest | 0.000 |
| 852 | — | — | — | wallEast, windowStile, windowSill | 0.000 |
| 854 | — | — | — | wallBack | 0.000 |
| 856 | — | — | — | roof | 0.000 |
| 876 | wallWest | 292.418 | wallEast-01 / windowSill-01 | — | — |
| 899 | wallEast, windowStile, windowSill | 292.418 | wallEast-01 / windowSill-01 | — | — |
| 902 | wallBack | 232.768 | wallBack-01 / wallBack-03 | — | — |
| 905 | roof | 146.351 | wallBack-01 / wallBack-03 | — | — |

The previous bake had 528 pairs per tick. The corrected bake has 741 pairs per tick, or 5,928 checks across eight release ticks. The plate and keeper bolt release at frame 820. The beam is the next member to release, at frame 843. The gust acts on steps 835 through 999, including the wall and roof releases on frames 850–856.

## Travel and release speed

Drift is final minus release position projected onto the unit wind direction, in metres. Speed excess is the greatest of the first three frame-to-frame speeds minus the mean free-fall speed over the corresponding interval, in m/s. The allowance is +0.5 m/s. Case 1 has no pushed pieces.

| Piece | Before drift (m) | After drift (m) | Before speed excess (m/s) | After speed excess (m/s) |
| --- | ---: | ---: | ---: | ---: |
| boltPlate-01 | +0.157 | +0.621 | +0.123 | +0.020 |
| boltPlate-02 | +0.409 | +0.690 | +0.123 | +0.020 |
| keeperBolt-01 | +0.743 | +1.037 | +0.159 | +0.020 |
| keeperBolt-02 | +1.416 | +1.466 | +0.270 | +0.020 |
| keeperBolt-03 | +2.720 | +1.453 | +0.230 | +0.020 |
| lowerPin-01 | +0.476 | +1.122 | +5.327 | +0.057 |
| lowerPin-02 | — | +2.092 | — | +0.057 |
| mainBeam-01 | +1.357 | +1.423 | +3.035 | +0.055 |
| mainBeam-02 | +0.357 | +1.214 | +2.133 | +0.055 |
| mainBeam-03 | +2.513 | +1.601 | +2.652 | +0.055 |
| postEast-01 | -0.755 | +1.367 | +2.681 | +0.052 |
| postEast-02 | +1.718 | +4.910 | +2.163 | +0.052 |
| postWest-01 | -0.385 | +1.935 | +5.704 | +0.052 |
| postWest-02 | +0.551 | +3.476 | +5.689 | +0.052 |
| braceEast-01 | +4.386 | +0.940 | +0.004 | +0.051 |
| braceEast-02 | — | +1.747 | — | +0.051 |
| braceWest-01 | +1.537 | +0.929 | +0.064 | +0.051 |
| braceWest-02 | — | +1.438 | — | +0.051 |
| kingPost-01 | +1.043 | +1.942 | +0.052 | +0.051 |
| kingPost-02 | — | +1.520 | — | +0.051 |
| wallWest-01 | -0.906 | +0.888 | +0.985 | +0.039 |
| wallWest-02 | -0.580 | +0.498 | +0.445 | +0.038 |
| wallWest-03 | -2.383 | +2.789 | +0.690 | +0.039 |
| wallWest-04 | -0.914 | +1.130 | +0.631 | +0.038 |
| wallEast-01 | +0.847 | +1.327 | +0.161 | +0.042 |
| wallEast-02 | +0.026 | +0.914 | +0.542 | +0.040 |
| wallEast-03 | +2.236 | +1.076 | +0.030 | +0.042 |
| wallEast-04 | +1.073 | +2.545 | +1.081 | +0.040 |
| windowStile-01 | +0.817 | +0.735 | +1.931 | +0.035 |
| windowStile-02 | — | +1.514 | — | +0.035 |
| windowSill-01 | +0.468 | +0.358 | +2.489 | +0.036 |
| windowSill-02 | — | +0.294 | — | +0.036 |
| wallBack-01 | -0.012 | +0.207 | +0.970 | +0.044 |
| wallBack-02 | -0.039 | +0.304 | +0.049 | +0.044 |
| wallBack-03 | -0.192 | +0.401 | +0.717 | +0.044 |
| wallBack-04 | +1.658 | +0.971 | +0.568 | +0.044 |
| roof-01 | -2.358 | +2.081 | +0.186 | +0.035 |
| roof-02 | +2.907 | +3.374 | +0.322 | +0.035 |

### Beam control bake

The recorder ran again with wind intensity zero. Geometry, release schedule, gravity and the recorder were identical within each comparison.

| Piece | Before, calm (m) | After, calm (m) | After, storm (m) |
| --- | ---: | ---: | ---: |
| mainBeam-01 | +1.9701 | +0.0006 | +1.4227 |
| mainBeam-02 | -0.0628 | +0.0007 | +1.2144 |
| mainBeam-03 | +1.8678 | +0.0032 | +1.6012 |

## Fracture surfaces and budgets

The GLB check matches each interior triangle to its mating shard in the assembled pose, then checks each edge-connected patch separately. Triangles with normals within 1° count as one facet orientation. Across 52 snapped patches the minimum count is 19 and the minimum angular spread is 106.5°. Both roof cuts lie on the ridge plane within 0.02 mm. All 32 previous piece IDs remain. The six newly fractured fittings and timbers each add a second piece.

The 38 pieces add 5,528 triangles to the 30,760 in the intact manifest, for 36,288 total. The limits are 400 pieces and 150,000 triangles. [Diorama budgets](../../docs/bar.md#budgets)

## Reproducibility

Two complete Blender 5.3.0 and Node 26.13.1 bakes produced the same three files byte for byte. The Node unit suite also records the shipped scene and compares the resulting track with the shipped bytes.

| SHA-256 input | Previous bake | Corrected bake, both runs |
| --- | --- | --- |
| `public/assets/pieces/pump-house.glb` | `94bd764045a7100434bc45579d5557121a7ccb2b4268c55e9de69a1e96e81215` | `d6df9196ce4131587a5c91edbbb830389c130bcfbb199536713cc3769cba1148` |
| `assets/bake/case1.json` | `e94e4c79eb610e5d72d98ddd619825f6641d4646fbc422a61bfd8e95edd33e1b` | `c57bf83aa5191ff985804da60e589887a7884ce2239462ad09df1ff2515bf28a` |
| `public/assets/tracks/case1.json` | `ea6a4242edafda3aa6cd69028ead0489acccbcac1529fbb9651763887f2b9f5b` | `b5684d1c797795cf7689c34c371ce1f60f90e93bf2ee093c5a9ac8328f9ff45d` |

Run `node tools/fracture/report.mjs` for the numerical tables and hashes. An optional project directory selects a previous set of assets. Run `CASE1_REBAKE=1 npm test -- tests/unit/fracture` to check both independent bakes against the shipped files.
