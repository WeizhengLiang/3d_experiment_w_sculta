# Bar file: After the Salt Storm

Every spec number lives in this file and nowhere else. Other documents and code comments link here.
**Status: confirmed by the owner on 2026-12-07 ("confirms").** A change to any value needs a new owner decision in [asks.md](asks.md).

## Owner's goal (quoted)

- "make a browser game ... that can show the fanciness of art and technical side" (2026-12-07)
- "start making the game you just proposed to a ready to release stage" (2026-12-07)
- Tools must be open source and agent friendly (2026-12-07).

## Reference frames per screen

There is no concept art yet. Until there is, each screen has a written frame. The owner can replace any frame with an image.

| Screen | Camera | What the frame shows |
| --- | --- | --- |
| Title | 3/4 view, 30° down, long lens | The pump-house diorama on a worn table at dusk. Storm wall on the horizon. Hand-lettered clay title. |
| Hub | 3/4 view, 35° down | The family salt works. Three case markers. Calm light. |
| Storm | 3/4 view, 35° down, slow drift | Dust and salt cross from the wind side. Light darkens. Buildings break and fall. |
| Investigate | Same as storm, player can orbit ±60° and zoom | Settled debris and sand layers. The hovered item glows softly. |
| Notebook and board | Paper overlay at 60% width | Clue cards and statement cards. The diorama blurs behind. |
| Result | Same as investigate | The true cause replays once. Short text. |

## Reference games (compare quality, never copy)

| Area | Reference |
| --- | --- |
| Clay look and handmade feel | Harold Halibut |
| Deduction from what a scene shows | Return of the Obra Dinn |
| Clear deduction UI | The Case of the Golden Idol |
| Weight of physical destruction | Teardown |
| Miniature framing | Real tilt-shift photographs of towns |

## Frame rate and devices

- Desktop floor: 60 fps at 1920×1080 on the high tier. Test devices: a MacBook Air M1 (Chrome, Safari) and an Intel Iris Xe laptop (Chrome, Edge).
- Storm peak floor: 50 fps on the same devices.
- Browsers: current Chrome, Edge, Safari and Firefox. WebGPU where the browser has it, WebGL 2 everywhere else.
- Phones and tablets: not a launch target. They must reach the title and play case 1 at 30 fps on the low tier.
  Test on one iPhone (Safari) and one Android phone (Chrome) before release. Phones are not a launch target (confirmed 2026-12-07).

## Budgets

| Budget | Value |
| --- | --- |
| First visit to the title | ≤ 3 MB transferred, ≤ 3 s on a 50 Mbps line |
| First visit to play case 1 | ≤ 12 MB transferred, ≤ 6 s |
| Returning visit to the title | ≤ 1 s |
| Tab memory | ≤ 500 MB desktop, ≤ 300 MB phone |
| Draw calls at the storm peak | ≤ 300 a frame |
| Live debris bodies | ≤ 300 at one time |
| Recorded collapse pieces | ≤ 400 for each diorama |
| Triangles for each diorama, pieces included | ≤ 150,000 |
| Texture files in the shipped build | ≤ 2 MB in total (the clay detail is procedural) |
| Storm particles | 1,000,000 WebGPU high, 200,000 WebGPU low, 50,000 WebGL 2 |
| Lights | 1 key light with shadows, 1 hemisphere fill, ≤ 4 point lights |
| Paid generation spend | 0 |
| Play time | 45 ± 10 minutes for a first-time player |
| Case length | about 15 minutes; storm sequence 30-60 s |

## Iconic items

The game copies no item from another game. Collect real-world photos before modeling, with each licence recorded:
salt-flat hexagon crust, evaporation pans, salt rakes and piles, dust storms, brine pools.
Keep reference photos outside the shipped build.

## The loop

| Item | Value |
| --- | --- |
| Ask register and decisions | [asks.md](asks.md) |
| Path ownership | [architecture.md](architecture.md#path-ownership) |
| Latest playable address | `http://127.0.0.1:4317`. A build loop in the hub (`preview/build-loop.sh`) builds each new main commit, skips a failing one, and `preview/serve.py` serves the newest good build. The build id on screen is the commit. Owner picks a hosted private preview later. |
| Build clock | every merge to main |
| Agents | one coordinator (Claude) and up to 4 Codex workers, one issue each, path-owned; autopilot runs the approved queue |
| Status updates | after each merged batch |

## Calibration (owner input)

- When the first look screenshot exists, the owner scores one comparison sheet from 0 to 10.
- Record how the owner plays: window size, browser, input device, line speed.

## Release gate

The game is ready to release when every done check in [release-parts.md](release-parts.md) passes on the release build.
