# Build plan

Milestones run in order. Issues inside a milestone run in parallel when their paths do not overlap.
Each issue names its stream from [architecture.md](architecture.md#path-ownership).

## Milestone 0: Foundation

1. **Foundation:** scaffold, contract, booting test scene, test hook, CI. Everything else waits for it.

## Milestone 1: Vertical slice (case 1, the pump house)

Run in parallel after the foundation merges:

2. **Look:** clay material, lighting presets, tilt-shift lens, salt-flat ground and sky, tier fallbacks.
3. **Storm:** wind field, GPU particles, storm phases, lightning with a flash limit.
4. **Physics:** Rapier world, breakables, debris cap, collapse replay, impact events.
5. **Scene and input:** diorama loader, camera rig, picking, keyboard cycling.
6. **Case logic:** case runtime and the case solver.
7. **UI:** title, pause, settings, notebook, dialogue panel, deduction board, result screen.
8. **Audio:** buses, wind sound, impacts, UI sounds, score, first-press unlock.
9. **Assets:** asset build script and the case 1 models.

Then, in order:

10. **Fracture and bake:** fracture case 1 breakables and record the collapse track (needs Blender).
11. **Case 1 content:** case data, dialogue, diorama manifest, end-to-end playthrough test.

Milestone 1 is done when a new player can play case 1 from the title to the result in the preview build.

## Milestone 2: Full game

12. Hub. 13. Case 2, the caravan stop. 14. Case 3, the beacon tower. 15. Ending and credits.

## Milestone 3: Release readiness

16. Performance and tiers against every budget. 17. Loading and caching. 18. Accessibility pass.
19. Stability: error reports and a soak test. 20. Legal: licence report, credits, privacy note.
21. Capture: screenshots and trailer. 22. Analytics events. 23. Release script and the whole-game review.

Milestone 3 is done when every check in [release-parts.md](release-parts.md) passes on the release build.
