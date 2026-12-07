# Architecture

This file is the contract between work streams. Change it by addition only.
Numbers (budgets, counts, frame rates) live in [bar.md](bar.md).

## Stack

TypeScript (strict), Vite, three.js (`three/webgpu`, `three/tsl`), Rapier (`@dimforge/rapier3d-deterministic-compat`),
Preact, zod, Tone.js, ZzFX, stats-gl, lil-gui (dev only). Tests: Vitest, Playwright, axe-core.
See [toolchain.md](toolchain.md) for why.

## Folder layout

| Path | What it holds |
| --- | --- |
| `index.html`, `src/main.ts` | Boot: tier detection, renderer, state machine, UI root, build id on screen |
| `src/core/` | The contract: game clock, typed events, state machine, settings, save data, quality tiers, test hook |
| `src/case/schema.ts` | The case data schema (zod). Part of the contract. |
| `src/case/` (other files) | Case runtime and the case solver |
| `src/render/` | Renderer setup, clay material, lighting, tilt-shift lens, ground and sky |
| `src/world/` | Wind field shared by effects and physics |
| `src/vfx/` | Storm particles, lightning, dust bursts |
| `src/physics/` | Rapier world, breakables, debris cap, collapse replay, impact events |
| `src/scene/` | Diorama loader, camera rig |
| `src/input/` | Pointer picking, hover, keyboard cycling of clickable items |
| `src/ui/` | Preact overlay: every menu and panel |
| `src/audio/` | Buses, wind sound, impacts, UI sounds, voice blips, score |
| `content/` | Case JSON, diorama manifests, `strings/en.json` |
| `assets/` | Asset sources: `.sculta` scripts, Blender fracture inputs |
| `tools/` | Build-time scripts: asset build, fracture, collapse bake, licence report |
| `public/assets/` | Generated, committed GLB files and collapse tracks |
| `tests/unit/`, `tests/e2e/` | Vitest and Playwright tests |

## Contract

### Game clock (`src/core/clock.ts`)

- One clock drives the game. Physics steps at a fixed 60 Hz. Rendering interpolates.
- `clock.timeScale` is the only time scale. UI animation uses wall time.
- In test builds, the test hook can pause the clock and step it by whole frames.

### Events (`src/core/events.ts`)

A typed event bus. Streams talk through events, not through each other's modules.

```ts
type Vec3 = [number, number, number];
type GameEvents = {
  "state:change": { from: GameStateId; to: GameStateId };
  "case:start": { caseId: string };
  "storm:phase": { caseId: string; phase: "calm" | "build" | "peak" | "settle" | "after"; intensity: number };
  "break": { objectId: string; kind: "snap" | "cut"; at: Vec3 };
  "impact": { objectId: string; at: Vec3; speed: number; material: "clay" | "wood" | "metal" | "salt" | "cloth" };
  "clue:found": { caseId: string; clueId: string };
  "statement:heard": { caseId: string; statementId: string };
  "deduction:submit": { caseId: string; causeId: string; links: { statementId: string; clueId: string }[] };
  "deduction:result": { caseId: string; correct: boolean; feedbackId: string };
  "settings:change": { settings: Settings };
};
```

### States (`src/core/state.ts`)

`boot → title → hub → caseIntro → storm → investigate ⇄ deduce → caseResult → hub … → credits`.
`pause` can enter from `storm`, `investigate` and `deduce`. Each state has `enter` and `exit` hooks.

### Settings and save data (`src/core/settings.ts`, `src/core/save.ts`)

- One zod schema for settings: volumes (master, music, effects, voice), text size, reduced motion,
  flash limit, camera shake, quality tier override, key bindings.
- Save data: version number, cases solved, clues found, statements heard, current state. Stored in `localStorage`.
- A save from an older version migrates or resets with a message. It never crashes the game.

### Case schema (`src/case/schema.ts`)

```ts
Case = {
  id, title, dioramaId, introTextId,
  storm: { durationS, windDir: Vec3, strength, trackUrl },
  clues: { id, objectId, titleId, textId, kind: "fall" | "break" | "layer" | "object", requires?: clueId[] }[],
  characters: { id, nameId, figure: FigureSpec }[],
  statements: { id, characterId, textId, unlockedBy?: clueId[] }[],
  causes: { id, textId, supportedBy: clueId[], ruledOutBy: clueId[] }[],
  answer: { causeId, links: { statementId, clueId }[] },   // links: the contradictions the player must show
  feedback: { id, textId }[],
}
```

All player-facing text is a text id into `content/strings/en.json`.

### Case solver (`src/case/solver.ts`, pure function)

For every case it proves: each clue and statement can be reached; each answer link is a real contradiction in the data;
exactly one cause is supported and not ruled out by the clues. A unit test runs it on every case file.

### Diorama manifest (`content/dioramas/*.json`)

```ts
Diorama = {
  id, sizeM: [width, depth],
  models: { id, url, at: Vec3, rotDeg: Vec3, material: "clay" | "wood" | "metal" | "salt" | "cloth",
            breakable?: { piecesUrl, kind: "snap" | "cut" }, clickable?: boolean }[],
  camera: { target: Vec3, distance, pitchDeg, yawDeg, orbitLimitDeg, zoom: [min, max] },
  light: "calm" | "storm" | "dusk",
}
```

### Collapse track (`public/assets/tracks/*.json`)

A recording of one deterministic Rapier run, made at build time by `tools/bake/`.
For each piece: its id, then position and rotation per physics frame. The game replays it on the game clock.
Clue pieces always come from the track. Only small debris runs live.

### Test hook (`src/core/debug.ts`)

Present only when `import.meta.env.VITE_TEST_HOOKS === "1"`. It is absent from release builds.

```ts
window.__salt = {
  buildId, tier, state(): GameStateId, goto(state, args?), pauseClock(), step(frames),
  ready(): boolean,   // true when the current screen has drawn its first full frame
  events: GameEvents[] // the last 200 events, for tests
};
```

### Quality tiers (`src/core/tier.ts`)

`webgpu-high`, `webgpu-low`, `webgl2`. Chosen before the first frame. The player can override it in settings.
Particle counts and other per-tier numbers are in [bar.md](bar.md).

## Path ownership

Each stream edits only its own paths. A need in another stream's paths becomes a new issue, never a side edit.

| Stream | Paths |
| --- | --- |
| Foundation (coordinator issues only after the first merge) | `package.json`, `package-lock.json`, configs, `index.html`, `src/main.ts`, `src/core/**`, `src/case/schema.ts`, `.github/**`, `docs/**` |
| Look | `src/render/**` |
| Storm | `src/world/**`, `src/vfx/**` |
| Physics | `src/physics/**`, `tools/bake/**` |
| Scene and input | `src/scene/**`, `src/input/**` |
| Case logic | `src/case/**` except `schema.ts` |
| UI | `src/ui/**` |
| Audio | `src/audio/**` |
| Assets | `assets/**`, `tools/assets/**`, `tools/fracture/**`, `public/assets/**` |
| Content | `content/**` |

Each stream also owns its tests: `tests/unit/<stream>/**` and `tests/e2e/<stream>/**`.

## Rules for every change

- The game boots at every commit on main. CI runs type check, unit tests, build and the smoke test.
- New dependencies go through a foundation issue, so `package.json` has one owner.
- No secrets, personal data or raw captures in the repository.
