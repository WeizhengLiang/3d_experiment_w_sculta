# Trailer plan

A 68 s cut for the store page, inside the 60-90 s target. Every shot is the real game: its own scenes, saves,
controls and recorded collapses, filmed one frame at a time on the game clock.

The takes live in [`tools/capture/takes.mjs`](../tools/capture/takes.mjs). A test keeps this table and that file the same.

## Shot list

| # | Time | Length | Take | What we see | What it shows |
| --- | --- | --- | --- | --- | --- |
| 1 | 0:00–0:06 | 6 s | `salt-works` | The family salt works in calm light. The camera drifts around the table. | Art: matte clay, the hexagon salt crust, the tilt-shift lens that makes it a miniature. |
| 2 | 0:06–0:12 | 6 s | `storm-front` | The pump house. The light turns cold and the first dust crosses the flats. | Technology: the GPU storm at the highest tier's [particle count](bar.md#budgets), and light that turns with it. |
| 3 | 0:12–0:22 | 10 s | `beam-breaks` | The bolt gives. Six seconds at quarter speed as the beam snaps and the roof opens. Then full speed to the ground. | Technology: fractured pieces and a physics recording, smooth between its own frames. |
| 4 | 0:22–0:30 | 8 s | `read-the-rubble` | Dusk. The camera turns around the wreck, and the beam end, the plate and the bolt are outlined in turn. | Both: the broken pieces on the ground are the evidence. |
| 5 | 0:30–0:35 | 5 s | `testimony` | Nell says that she saw the beam go west. | Art: the clay villagers and the paper panels. The hook: her words do not fit the rubble. |
| 6 | 0:35–0:42 | 7 s | `contradiction` | The deduction board. Two statements are linked to the clues that contradict them. | The game itself: what the player does. |
| 7 | 0:42–0:47 | 5 s | `cart-falls` | The caravan stop. The cart tips and the stall comes down. | Both: a second place, another way to fall. |
| 8 | 0:47–0:59 | 12 s | `tower-goes-over` | A guy rope parts. At quarter speed the frame snaps and tears the other ropes out. The tower goes over at full speed. | Technology: the biggest collapse, in the strongest storm. |
| 9 | 0:59–1:04 | 5 s | `works-rebuilt` | The salt works again, with the racks, the cart and the salt that the solved cases brought back. | Art: calm after the storm. The player's work changes the place. |
| 10 | 1:04–1:08 | 4 s | `title-card` | The title screen at dusk. | The name of the game. |

Shots 5, 6 and 10 keep the interface. The others are clean.
No shot names a culprit, the cause of a case or the ending.

## Make it

```sh
node tools/capture/shots.mjs            # every screen, with and without the interface
node tools/capture/shots.mjs --check    # again: fails if any image differs, and writes nothing
node tools/capture/film.mjs             # every take, then trailer.mp4
node tools/capture/film.mjs beam-breaks # one take
node tools/capture/film.mjs --fps 12 --tier webgl2 # a quick draft, to check the framing
node --test tools/capture/*.test.mjs    # the schedule, this table, and the tools in real browsers
```

- The output goes to `captures/`, which git ignores. Its `about.json` files name the commit, browser, graphics and tier.
- The tools start the game in each Chromium setup they know, best first, until one runs the highest tier. They print
  that tier and the renderer that draws it, and hold every capture of the run to both. If the game falls back to a
  lower tier, the tools open it again. After three tries, that capture fails.
- If that renderer is SwiftShader, the browser had no GPU: the picture is the same tier, drawn slowly in software.
  Run the final capture where Chromium can reach the GPU.
- It needs ffmpeg, and Chromium from `npx playwright install chromium`.

## Left to the edit

- **Sound.** The takes are silent, because game time stands still between frames. Record the wind, impacts and score
  from normal play, and cut them to the picture.
- **Text.** The takes carry no captions. If the store wants some, put them over shots 1, 3 and 4.
- **The title.** Shot 10 shows the working title. Film it again when the owner has chosen the final one.
