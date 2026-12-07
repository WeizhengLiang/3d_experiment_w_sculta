# The parts a game needs before release

This file lists every big part a production game needs before release, with a done check for each part.
The release gate is simple: every done check below passes on the release build.
Tool picks come from [toolchain.md](toolchain.md). Numbers come from [bar.md](bar.md).

## How this list was made

- **First pass:** design, code, art, audio, UI, testing, release.
- **Second pass:** the first pass described what makes a game. It missed what lets a game ship.
  It added production, the asset and build pipeline, operations after launch, and legal work.
  It also made accessibility, localization readiness and save data explicit.

## 1. Production

Scope, milestones, the bar, the ask register, task tracking.

- Sub-parts: bar file, ask register and decisions, issues with allowed paths, milestones, status updates.
- Done check: every top-priority row in [asks.md](asks.md) is closed with proof from the release build.

## 2. Game design and content

Rules, the three cases, story and dialogue, onboarding, fairness.

- Sub-parts: case data, clue rules, statements, causes, hub, the teaching case, the ending.
- Done check: the case solver test proves each case is solvable and has exactly one consistent cause.
  Three first-time players solve case 1 without help.

## 3. Engine and runtime

Renderer, physics, game clock, state machine, input, camera, save data, settings.

- Sub-parts: renderer tiers, deterministic physics, collapse replay, picking, keyboard focus, save and settings storage.
- Done check: the game boots on WebGPU and on WebGL 2. A save made in case 2 loads after a reload.

## 4. Art

Art direction, models, materials and shaders, lighting, effects, characters and animation, UI art and fonts.

- Sub-parts: clay material, tilt-shift lens, salt-flat ground and sky, buildings, fracture pieces, storm effects, clay figures.
- Done check: screenshots of each screen pass the owner's comparison against the reference frames in [bar.md](bar.md).

## 5. Audio

Sound effects, ambience, music, voices, mix.

- Sub-parts: wind that follows the storm, impacts from physics events, UI sounds, voice blips, score, volume settings.
- Done check: sound plays from the first press on every target browser. Loudness and clipping checks pass.
  A person has listened to every screen.

## 6. UI and UX

Title, menus, settings, pause, notebook, dialogue, deduction board, results, credits.

- Sub-parts: keyboard and pointer control on every screen, text from one string table, readable text sizes.
- Done check: every screen works with keyboard only and with pointer only. No text clips at 1280×720 or at 200% text size.

## 7. Asset and build pipeline

Asset scripts, fracture and bake tools, optimization, bundling, CI, preview builds.

- Sub-parts: model scripts to GLB, fracture, collapse bake, glTF optimization, hashed build, CI checks, preview server.
- Done check: one command rebuilds every generated asset. CI passes on main. The preview serves the newest main build.

## 8. Quality

Unit tests, browser tests, playtests, performance, stability, accessibility, browser and device matrix.

- Sub-parts: logic tests, a menu-path smoke test, screenshot tests, frame-time runs, a soak test, axe checks.
- Done check: the release build meets every frame-rate and memory budget in [bar.md](bar.md).
  A 30-minute soak has zero errors. axe finds zero serious violations.

## 9. Release and operations

Hosting, loading and caching, versioning, error reports, analytics, store page, trailer and screenshots, patches.

- Sub-parts: release build script, build id on screen, error reporting, analytics events, capture pipeline, store text.
- Done check: the release script refuses a dirty tree or a failing check. The store page has its screenshots and trailer.
  A test error reaches the error dashboard.

## 10. Legal and business

Licences and credits, privacy, the name check, price, age rating if a store asks for one.

- Sub-parts: dependency licence report, asset licence manifest, credits screen, privacy note, title search.
- Done check: every shipped dependency and asset has a licence that allows commercial use, listed in the credits.
  The privacy note matches what analytics and error reports collect. The owner has approved the final title.
