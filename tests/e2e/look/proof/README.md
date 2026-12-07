# Clay, salt and lens comparison

The WebGL 2 frames below use the tier from the visual review. Each column uses the same camera, focus, light and viewport. Open a full frame for its original 1280 × 720 pixels. The crops magnify those pixels with nearest-neighbour sampling.

| View | Before | After |
| --- | --- | --- |
| 1 m clay box, calm light | [Full frame](webgl2/before/metre-box.webp) | [Full frame](webgl2/after/metre-box.webp) |
| Clay face, 3× | ![Original clay face](webgl2/before/clay-3x.webp) | ![Polished clay face](webgl2/after/clay-3x.webp) |
| Salt bed, calm light | [Full frame](webgl2/before/salt.webp) | [Full frame](webgl2/after/salt.webp) |
| Salt ridges, 3× | ![Original salt plates](webgl2/before/salt-3x.webp) | ![Polished salt plates](webgl2/after/salt-3x.webp) |
| Title cube, dusk light | [Full frame](webgl2/before/title.webp) | [Full frame](webgl2/after/title.webp) |
| Top edge against sky, 4× | ![Original cube edge](webgl2/before/edge-4x.webp) | ![Polished cube edge](webgl2/after/edge-4x.webp) |

The other two tiers have the same six views. [WebGPU low before](webgpu-low/before/) · [WebGPU low after](webgpu-low/after/) · [WebGPU high before](webgpu-high/before/) · [WebGPU high after](webgpu-high/after/)

## Surface measurements

Individual clay impressions span 24.0–48.9 mm along their long axis. The salt tile contains eight pentagons, twenty hexagons and eight heptagons. Their area-equivalent diameters span 0.312–0.642 m, a 2.05× range. The shaded ridges use a height field with opposite slopes on the two sides of each crest.

## GPU timing and edge measurements

| Tier | Before, ms | After, ms | Change | Mean fringe width before → after |
| --- | ---: | ---: | ---: | ---: |
| WebGL 2 | 22.74 | 20.60 | −9.4% | 5.20 → 0.00 px |
| WebGPU low | 24.55 | 22.27 | −9.3% | 7.27 → 0.00 px |
| WebGPU high | 33.54 | 28.60 | −14.7% | 6.99 → 0.00 px |

Both revisions rendered the unmodified 1280 × 720 title scene at dusk in Chromium 159.0.8154.6 on arm64 macOS using SwiftShader. The before renderer came from `d7b0d1740607`, whose render sources match the reviewed `89158c5527f3`. The test probe and browser flags were identical. WebGPU presented to the probe’s offscreen target.

Each timing is the median of five batches. Each batch discarded five warm-up frames and took the median of 41 frames using render-pass timestamp queries. The revisions ran in separate pages in one browser, with the order alternating between batches. The comparison covers steady-state GPU rendering on this software adapter.

The edge measurement used the title camera with a white unlit cube against a black sky. The test checked for one silhouette crossing in each of 150 columns and counted intermediate-intensity pixels on either side. The original renderer failed the one-pixel allowance on every tier. All three passed after the change.

Run `npx playwright test -c tests/e2e/look/playwright.config.ts` to regenerate the PNG captures and run the original light, focus and material checks. Run `npm test -- tests/unit/render` for the scale, plate geometry and ridge-normal checks.
