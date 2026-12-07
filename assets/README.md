# Pump-house models

Run `node tools/assets/build.mjs` after `npm ci`. Each script in `sculta/` builds one metre-scale, Y-up GLB with its ground plane at zero. The [manifest](../public/assets/manifest.json) counts drawn triangles for one placement of each model, including repeated meshes. Run `node --test tools/assets/*.test.mjs` to check the build and load the shipped files with Three.js and its Meshopt decoder.

The pump house exposes `wallWest`, `wallEast`, `wallBack`, `roof`, `mainBeam`, `boltPlate`, `keeperBolt`, `pipe` and `wheel`. Each villager exposes `body`, `head`, `armL` and `armR` with its clothing and accessories attached. The [contact sheet](case-1-contact-sheet.png) shows the optimized GLBs.

## Photographic references

- The broad scraper and the low salt piles along the pan margins draw on Sandip Dey’s *Marakkanam Salt Pans*. [Photograph](https://commons.wikimedia.org/wiki/File:Marakkanam_Salt_Pans.JPG) · [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/)
- Diego Delso’s photograph of a salt carrier at Maras gives a human scale for the salt works. [Photograph](https://commons.wikimedia.org/wiki/File:Salineras_de_Maras,_Maras,_Per%C3%BA,_2015-07-30,_DD_17.JPG) · [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)
