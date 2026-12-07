# Ask register and decisions

Every owner message maps to a row. Rows are ranked by how often the owner repeats them.
A repeat marks the last fix as failed. Only evidence from a named build can close a row.

## Asks

| Id | Owner's words (2026-12-07) | Rule for every instance | Repeats | Status |
| --- | --- | --- | --- | --- |
| A1 | "make a browser game. any game that can show the fanciness of art and technical side" | The game must show off both art and technology in a browser. | 1 | open |
| A2 | "randomly pick a big game genre, and then randomly pick a sub genre ... until we have a logical detail game" | Concept choices come from real random narrowing with a record. | 1 | done: [concept.md](concept.md) |
| A3 | "make this a universal hard skill rule for anything use this narrowing repeat method" | Every narrowing run follows the top-down-narrowing skill. | 1 | done: user skill `top-down-narrowing` |
| A4 | "what are the big parts a production level game need to be able to release?" | Keep the release parts and their done checks current. | 1 | done: [release-parts.md](release-parts.md) |
| A5 | "find out the best fit open source ai agent friendly tool for each" | Every tool is open source and agent friendly, picked with evidence. | 1 | done: [toolchain.md](toolchain.md) |
| A6 | "start making the game you just proposed to a ready to release stage" | Build until every release done check passes. | 1 | open |
| A7 | "1. yes" (autopilot for #4-#14, 8 hours, Claude reviewer) | Run the approved queue unattended; report each needs-owner item. | 1 | running |
| A8 | "2. yes" (install Blender and ffmpeg) | Fracture and audio tools are installed on the build machine. | 1 | in progress |
| A9 | "3. confirms" (the values in bar.md) | Treat bar.md as the confirmed target. | 1 | done: [bar.md](bar.md) |
| A10 | "autopilot may run all follow up issues" | Label every milestone 2 and 3 issue and every review fix issue for autopilot; keep the queue running until they close. | 1 | running |

## Decisions

| Id | Date | Decision | Why | Who |
| --- | --- | --- | --- | --- |
| D1 | 2026-12-07 | Concept: After the Salt Storm (working title) | Random roll, seed 3889148759, zero rerolls | roll, owner accepted |
| D2 | 2026-12-07 | Engine: three.js with WebGPU and a WebGL 2 fallback | Scored 43, highest | scored run |
| D3 | 2026-12-07 | Dialogue is typed JSON, not inkjs | The board and the solver read statements as data | scored run |
| D4 | 2026-12-07 | The collapse that holds clues is recorded at build time and replayed | Evidence must be the same on every play | coordinator |
| D5 | 2026-12-07 | Every number in bar.md was proposed until the owner confirmed it | The owner had not set budgets yet | coordinator |
| D6 | 2026-12-07 | bar.md is confirmed; phones are not a launch target | Owner: "confirms" | owner |
| D7 | 2026-12-07 | Autopilot runs #4-#14 for 8 hours with up to 4 workers and a Claude reviewer | Owner: "yes" | owner |
| D8 | 2026-12-07 | Blender and ffmpeg are installed with Homebrew | Owner: "yes" | owner |
| D9 | 2026-12-07 | The latest playable address moves from port 4173 to 4317 | Another project on this machine already uses 4173 | coordinator |
| D10 | 2026-12-07 | Autopilot runs #21-#33 and every later follow-up issue; when a run ends with work left, the coordinator restarts it | Owner: "autopilot may run all follow up issues" | owner |

## Only the owner can decide

- The hosting service and the release store (default: decide at milestone 3).
- The final game title (default: keep the working title until milestone 3).
- Price and business model (default: free browser game).
