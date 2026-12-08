# Pump-house title

Cold release build, headless Chromium with SwiftShader WebGL 2, device pixel ratio 1, cache disabled, 50 Mbps and zero added latency.

| Release screenshot | Menu and diorama still painted | Transfer by first paint¹ | Live diorama frame | Transfer through live frame¹ |
| --- | ---: | ---: | ---: | ---: |
| [1280 × 720](title-1280x720.png) | 144 ms | ≤ 418,629 B | 2,209 ms | 790,546 B |
| [1920 × 1080](title-1920x1080.png) | 160 ms | ≤ 790,546 B | 2,152 ms | 790,546 B |

¹ Each column charges the full browser-reported transfer size of every request started by that frame, including the document. First paint uses the later of the lettering and background image paint timestamps. Live frame time includes the animation frame following model installation.

The screenshots show the live scene with the loading still removed. The pump house's leftmost projected vertex is at x = 646 px in the 720p frame and x = 969 px in the 1080p frame. This leaves over 120 px and 385 px of clearance from the menu respectively, including its shadow. The still comes from the same 1920 × 1080 WebGL 2 camera with the menu and HUD hidden.

Run `npx playwright test -c tests/e2e/title/playwright.config.ts` to compare both frames with the linked baselines and measure another cold visit. Playwright saves the screenshots from that run under `tests/e2e/title/captures/`.
