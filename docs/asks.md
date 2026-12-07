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

## Decisions

| Id | Date | Decision | Why | Who |
| --- | --- | --- | --- | --- |
| D1 | 2026-12-07 | Concept: After the Salt Storm (working title) | Random roll, seed 3889148759, zero rerolls | roll, owner accepted |
| D2 | 2026-12-07 | Engine: three.js with WebGPU and a WebGL 2 fallback | Scored 43, highest | scored run |
| D3 | 2026-12-07 | Dialogue is typed JSON, not inkjs | The board and the solver read statements as data | scored run |
| D4 | 2026-12-07 | The collapse that holds clues is recorded at build time and replayed | Evidence must be the same on every play | coordinator |
| D5 | 2026-12-07 | Every number in bar.md is proposed until the owner confirms it | The owner has not set budgets yet | coordinator |

## Only the owner can decide

- Phones and tablets in or out of the launch scope (default: out, but case 1 must run on the low tier).
- The hosting service and the release store (default: decide at milestone 3).
- The final game title (default: keep the working title until milestone 3).
- Price and business model (default: free browser game).
- Installing Blender and ffmpeg on this machine for fracture and audio checks (default: install with Homebrew).
