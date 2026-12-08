# Sculta model library

Run `node tools/assets/build.mjs` after `npm ci`. Each script in `sculta/` builds one metre-scale, Y-up GLB with its ground plane at zero. The [manifest](../public/assets/manifest.json) counts drawn triangles for one placement of each model, including repeated meshes. Run `node --test tools/assets/*.test.mjs` to check the build and load the shipped files with Three.js and its Meshopt decoder.

The pump house exposes `wallWest`, `wallEast`, `wallBack`, `roof`, `mainBeam`, `boltPlate`, `keeperBolt`, `pipe` and `wheel`. Each villager exposes `body`, `head`, `armL` and `armR` with its clothing and accessories attached. The [contact sheet](case-1-contact-sheet.png) shows the optimized GLBs.

## Family salt works, caravan stop and beacon tower

The [contact sheet](hub-caravan-beacon-contact-sheet.png) shows all 18 new models rendered from the optimized GLBs. At the salt works, the three route stones carry a pump, a cartwheel and a lantern. One, two and three raised studs repeat those cues on their bases.

The caravan cart exposes `wheelL`, `wheelR`, `axle`, `bed` and `tailgate`. Salt sacks are separate placements, so the bed can be shown empty. On the market stall, `frontBeam`, `backBeam`, `rafterW` and `rafterE` can each fall independently of the `awning`, `counter` and four corner posts. The rest-stop shelter stays standing in case 2.

The tower has four separate legs, eight cross braces, a `platform` and a `lampHousing`. Each guy and stake carry the same corner suffix (`SW`, `SE`, `NW`, `NE`). For the cut-rope clue, the `stakeTail` and `towerLength` meshes meet on a flat plane inside `guySW`. The trader’s ledger and the keeper’s hand lantern follow their left arms. Both complete figure specs are in [villagers.json](villagers.json).

### Triangle totals

The intact estimate multiplies each model’s drawn triangles by the number of placements listed below. Each scene reserves an equal number of triangles for fracture pieces, following the case 1 budget test. [Project budget](../docs/bar.md#budgets)

| Diorama | Intact | Fracture allowance | Combined | Spare under 150,000 |
| --- | ---: | ---: | ---: | ---: |
| Family salt works | 21,024 | 21,024 | 42,048 | 107,952 |
| Caravan stop | 36,640 | 36,640 | 73,280 | 76,720 |
| Beacon tower | 32,296 | 32,296 | 64,592 | 85,408 |

The hub count includes two drying racks, two heap clusters, the harvester and the neighbour. Case 2 includes six sacks, the trader, the harvester and the neighbour. Case 3 includes two guide-rope lines, the keeper, the harvester and the trader. All other pictured assets count once in their respective scenes. Run `node --test assets/dioramas.test.mjs tools/assets/*.test.mjs` to check the placements, part names, figure specs and shipped triangle counts.

## Photographic references

- The broad scraper and the low salt piles along the pan margins draw on Sandip Dey’s *Marakkanam Salt Pans*. [Photograph](https://commons.wikimedia.org/wiki/File:Marakkanam_Salt_Pans.JPG) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Diego Delso’s photograph of a salt carrier at Maras gives a human scale for the salt works. [Photograph](https://commons.wikimedia.org/wiki/File:Salineras_de_Maras,_Maras,_Per%C3%BA,_2015-07-30,_DD_17.JPG) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
