# Toolchain

Every tool below was picked by the top-down narrowing method in scored mode.
The plan, the scores and the evidence are in [decisions/toolchain-plan.json](decisions/toolchain-plan.json).
The result is in [decisions/toolchain-result.json](decisions/toolchain-result.json) (seed 20261207).

## Criteria (written before scoring)

| Criterion | Weight | Meaning |
| --- | --- | --- |
| licence | gate | Open source, and allows a closed commercial game. Copyleft is fine only for tools whose output we ship. |
| browser | gate | Runs in the browser, or is a build-time tool for a browser game. |
| text_io | 3 | An agent works it through text: code, config or a command line. |
| verify | 3 | An agent can check its own result without a person: headless runs, tests, screenshots. |
| job_fit | 3 | Fits this game's job. |
| maintained | 2 | 3: release under 6 months old. 2: under 12. 1: under 24. 0: older. |
| agent_knowledge | 2 | How well agents already know it. |
| runtime_cost | 1 | Bytes and CPU it adds to the shipped game. 3 means none or tiny. |

## Picks

| Part | Job | Pick | Score | Runner-up |
| --- | --- | --- | --- | --- |
| Engine | Renderer and scene | three.js (WebGPURenderer, TSL, WebGL 2 fallback) | 43 | Babylon.js 40 |
| Engine | Rigid-body physics | Rapier, deterministic build | 43 | Jolt 40 |
| Engine | Developer tuning panel | lil-gui (dev builds only) | 37 | URL flags 35 |
| Art | Pre-fracture of breakable meshes | Blender Cell Fracture, headless | 38 | Sculta cuts 37 |
| Art | Hard-surface models | Sculta CLI | 40 | Blender 38 |
| Design and content | Dialogue and statements | Typed JSON data (our schema) | 42 | ink + inkjs 36 |
| Design and content | Case data validation | zod | 43 | ajv 36 |
| UI and UX | HTML overlay | Preact | 44 | Svelte 42 |
| Audio | Sound effects | Procedural Web Audio + ZzFX | 38 | CC0 recordings 32 |
| Audio | Music | Tone.js generative score | 40 | Strudel, rendered offline 35 |
| Pipeline | Bundler and dev server | Vite | 44 | Parcel 42 |
| Pipeline | glTF optimization | glTF-Transform CLI | 44 | gltfpack 39 |
| Quality | Unit and logic tests | Vitest | 44 | Jest 41 |
| Quality | Browser tests and screenshots | Playwright | 44 | Puppeteer 41 |
| Quality | Accessibility checks | axe-core via @axe-core/playwright | 44 | pa11y 39 |
| Quality | Frame-time monitor | stats-gl | 42 | own timers 41 |
| Operations | Crash and error reports | Sentry browser SDK to self-hosted GlitchTip | 40 | own reporter 39 |
| Operations | Play analytics | Umami, self-hosted | 39 | Plausible CE 36 |
| Operations | Screenshots and trailer | Playwright + stepped game clock + ffmpeg | 44 | MediaRecorder 36 |
| Legal | Licence report and credits | license-checker-rseidelsohn | 42 | own script 39 |

Not scored, because they already exist or are the owner's choice:
GitHub issues and Actions (the hub uses them), TypeScript, and the hosting service (owner input).

## Close calls and how we use them

- **Fracture (38 against 37).** Blender makes the jagged "snapped" pieces with inner faces.
  Sculta makes the clean "cut" pieces, because an exact plane cut is its strength. Both outputs are committed GLB files.
- **Dialogue.** The concept first named inkjs. The scored run picked typed JSON,
  because the deduction board and the case solver must read each statement as data.
- **Errors (40 against 39).** Start with the Sentry SDK pointed at GlitchTip. If hosting GlitchTip is too much work,
  the fallback is our own small reporter that keeps the last crash across a reload.

## Licence notes

- Sculta and Blender are GPL tools. We ship only their output, which stays ours. Never import their code into `src/`.
- Strudel (AGPL) and MusicGen (non-commercial weights) are out of the shipped game.
- three-pinata shows MIT on npm but has no licence file on GitHub. It is not used.
- Check the licence report again before each release (part 10 in [release-parts.md](release-parts.md)).

## Machine setup

- Node.js 22 or later. npm is the package manager.
- Sculta runs from npm (`sculta-3d`, version pinned in `package.json`). Generated GLB files are committed, so CI does not need it.
- Blender 4.2 or later, only for fracture work. Generated pieces are committed, so CI does not need it.
- ffmpeg, only for loudness checks and trailer capture.
