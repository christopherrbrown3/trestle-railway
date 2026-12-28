# Village kit

The [scenery kit](../src/village/index.ts) builds static Three.js models in prototype metres. The editor stores plain placements. Resolve ground elevation and any lift before passing the final world coordinates to the kit. Local Y is up, the main doorway faces +Z and yaw is in radians about +Y. The postal van faces +X. The centre of the building walls sets the horizontal origin.

```ts
const village = createVillage([
  { kind: 'station', x: 120, y: 26.4, z: 52.9, seed: 782 },
  ...[92, 104, 116, 128, 140, 152].map(x => ({
    kind: 'platform' as const, x, y: 26, z: 59.3
  })),
])
scene.add(village.root)
await village.ready
village.setNight(0.8)
// Call village.dispose() when replacing this group.
```

`VillagePlacement` also accepts `yaw`, `scale` and `seed`, defaulting to 0, 1 and 1. Use positive uniform scales. `villageFootprints` gives conservative centred envelopes for all solid parts, including overhangs and entrance steps. Soft shadows and light pools can extend beyond these bounds.

| Kind | Width × depth × height (m) |
| --- | --- |
| station | 20.4 × 13.8 × 11 |
| platform | 12 × 5 × 0.4 |
| chalet | 10 × 8 × 9.3 |
| inn | 14 × 10 × 12.6 |
| church | 11 × 16 × 25 |
| shed | 7 × 5 × 4.6 |
| van | 4.4 × 1.9 × 2.1 |
| lamp | 0.55 × 1.15 × 3.8 |
| bench | 2 × 0.7 × 1 |
| traveler | 1 × 0.7 × 1.8 |
| luggage | 1.2 × 0.8 × 0.5 |
| fence | 4 × 0.4 × 1.2 |
| depot | 36 × 17.8 × 10.2 |
| tipple | 14 × 12 × 18 |
| camphouse | 7.1 × 11.6 × 7.1 |
| store | 7.8 × 14.6 × 8.3 |
| chapel | 7.6 × 17.2 × 16.1 |
| tank | 7.2 × 9.6 × 12 |
| signal | 2.4 × 1.2 × 6.4 |
| mailcart | 2.4 × 1.2 × 1.75 |
| crossbuck | 1.5 × 0.5 × 3.8 |

For the straight platform road at z = 64, the deck edge is z = 61.8, 2.2 m from the rail centre. Repeat modules every 12 m. The 16 × 7.8 m station wall meets the back edge of the deck. The canopy extends to local z = 6.85. Place the station and loose platform props 0.4 m above the module origin. With the field 0.51 m below the running surface, the station and platform masonry extend 1.1 m and 0.65 m below their respective origins. The other houses have about 0.55 m of buried footing and need level sites.

The kit combines geometry by finish in 128 m cells. All cells share materials. The 40 village placements in the original Lichtensee layout use 178,102 triangles, 46 batches before culling and 13.22 MiB of geometry buffers. The daylight setting hides the glow batch. Night blend is clamped to 0–1 and changes selected windows, lamps, floor pools, signs and dials without adding lights. Clocks and timetable are static scenery. Window reflections are painted into the glass map. The producer supplies the environment, terrain, rail infrastructure and moving train.

## Laurel Gap

The three coal town buildings face +Z. [Field](../src/world/field.ts) grades a level site under each, including the porch and front steps. The company house stands on stone piers that reach 0.78 m below grade. At scale 1 the stairs end at z = 5.70 m for the deepest porch, 7.25 m for the store and 8.56 m for the chapel. To line up a street, set the wall centres back by those distances. The buildings remain in preview until the expansion opens.

The house seed picks a paint scheme, a narrow stoop or one of two full porches, tin colour and window curtains. Seeds 1–3 show all three porches. The store has a loading porch, a brick parapet and a roof that drains to the yard. The chapel has a white clapboard nave, board-and-batten gables and a louvred tower. Window glass uses painted reflections in daylight. After dusk the rooms atlas lights selected windows without adding lights.

| Building | Vertices, including contact shadows | Station equivalents (54,000 vertices each) |
| --- | ---: | ---: |
| Company house | 10,176 to 11,080 | 0.2052 with close-set balusters |
| Company store | 18,767 | 0.3475 |
| Clapboard chapel | 24,800 | 0.4593 |

The editor charges the highest measured count for each kind. [Coal town tests](../test/coal-town.test.ts) check the weights against the actual buffers, including transparent faces. For review, run `node scripts/review-shots.mjs webkit --world bench --label k2` and repeat for `--world twin`. Keep the results in ignored `output/review/`.

### Townspeople

On Appalachian land a `traveler` is one of six [Blender people](../tools/scenery/people/README.md) in the dress of the 1940s: a station agent, a miner, a lady, a child who waves, a trackman and a traveller. The seed picks the person, and small changes of height and tone keep two of the same apart. [People](../src/village/appalachian/people.ts) loads `people.glb` with the first board that has one of them and draws everyone who is the same person at the same level as instances. The full level shows from 40 device pixels per metre where close detail is allowed, the middle one from 10, the far one from 4 and a crowd level of 58 triangles from 1.6. Below that nobody is drawn, and only the two closer levels cast shadows. Somebody placed larger keeps each level from further off. Everybody in the picture shares one budget, shadows included: 120,000 triangles where close detail is allowed and 36,000 elsewhere. All of Laurel Gap fits at its best level. On a board packed with travellers half of the room goes to the nearest at full detail, and the rest get plainer from the back until they fit. The last step is a dot of 15 triangles, drawn only when the picture is full. The [render budget](library.md#render-budget) lets a layout hold 2,285 travellers, and all of them fit as dots, so nobody drops out. If a change to the models ever broke that, the furthest would go before the budget did. Alpine and winter layouts keep the plain figure and download nothing.

### Trackside pieces

The water tank, signal, crossing sign and mail cart are [Blender models](../tools/scenery/trackside/README.md) that share one file, one sheet of finishes and one material. [Trackside](../src/village/appalachian/trackside.ts) loads `trackside.glb` with the first board that has one of them and draws every copy of a piece as an instance. Until it arrives, or if it fails, plain outlines of the same size built from workshop parts hold the places.

The railway calls `village.setDetail(height, full)` once a picture with the height of the drawing buffer and whether the device and quality setting may show close detail. A piece then shows its full level from 24 device pixels per metre and its middle level from 5, with a tenth of slack at each edge. `trackside-detail.glb` holds the full level and maps at twice the size. It loads after a board's first picture, when a camera comes near. Phones on Auto and Economy views never ask for it. Edited tables share both files until the last one leaves, so an edit made close up keeps its detail. Pieces at full detail add up to at most 260,000 triangles, nearest first. `village.settled()` resolves when no close detail is on its way, for captures.

A seed sets how light or warm the paint has weathered and whether a signal's upper head shows green or amber. The lower head stays red. From late dusk the lenses and the tank's work lamp glow, and that lamp lights the frame below it. The model knows which surfaces see the lamp, and the shader works out its light for each pixel. Each lamp marker in the file gets a soft halo, drawn only while the lamp shines toward the camera, so a signal shows across the valley.

| Piece | Vertices, middle and far | Station equivalents |
| --- | ---: | ---: |
| Water tank | 7,990 | 0.148 |
| Signal | 1,538 | 0.028 |
| Mail cart | 804 | 0.015 |
| Crossing sign | 393 | 0.007 |

The tank and the signal grade their own level site. Turn the tank's front to the line: its raised spout then stops at the edge of the footprint, 2.6 m from the centre line on either gauge and above every train. The cart rests on the depot's platform. [Trackside tests](../test/trackside.test.ts) check the outlines, clearances, costs, loading and light against the shipped files.

### Appalachian finishes

[Workshop](../src/village/workshop.ts) batches each finish per cell. Only placements using these finishes request their maps. Apply vertex tints to the neutral stock. Dimensions below are in metres at scale 1.

| Finish | Use |
| --- | --- |
| `brick` | A 3.52 m square with 44 running-bond courses and 16 bricks across. Each brick and joint spans 22 × 8 cm. Keep V continuous across separate wall bands. The relief map loads with the colour map, into a channel of the [relief sheet](#relief-sheet). |
| `timber` | 3.6 × 1.8 m. Grain runs along U. Boxes and applied trim vary the cut and orient the grain along their long dimension in the wall plane. `b.dressed('timber', tint, x, y, z, length, height, depth)` cuts a chamfer along X. Pass `false` as the last argument to omit buried ends. It also accepts `lime` and `tin`. |
| `clapboard` | Use `b.clapboards(tint, width, base, eave)` on the +Z face of the wall. Sixteen courses per 4.8 × 2.56 m sample, with a 26 mm projection at each lap. Window glass and casing must clear the lap. |
| `tin` | Zinc sheet and relief, 4 × 4 m. `b.tinRoof(tint, width, run, drop)` starts at the local ridge and falls towards +Z. The seams follow the slope and are about 50 cm apart. |
| `panes` | `b.glass(x, y, z, w, h, slot, 'panes')` reflects wooded ridges. Slot 0 stays dark and 1–3 have different curtains. Pass `undefined` for a seeded choice. |
| `signs` | Import `lettering` from the workshop and pass its UVs to `b.panel('signs', 0xffffff, x, y, z, w, h, lettering('depot'))`. The atlas has `depot` (Laurel Gap), `freight`, `tickets`, `road` (Ridge & Hollow R.R.), `railroad` and `crossing` for the two crossbuck arms. The buildings use `coal`, `store`, `open` and `chapel`. |

### Relief sheet

A relief map is one grey height, so brick, granite, flags and tin each fill one channel of a single 768 px texture instead of holding one apiece. The `tiles` of the Swiss roofs have a second sheet. A map is drawn into its channel the first time a finish needs it, and `readRelief` in the workshop picks the channel in the shader. One program serves every finish with bumps. To add a relief, give it a free channel in `reliefs`.

## Sources and local inspection

Geometry, surface patterns, original poster illustration and lettering layouts are authored in this repository. [The generator](../tools/village/surfaces.mjs) uses the pinned [Manrope](../public/notices/manrope.txt) and [Oswald](../public/notices/oswald.txt) fonts under the SIL OFL. Run `node tools/village/surfaces.mjs` from the root with Playwright Chromium installed. It writes twenty local WebP maps under `public/village`. Add `--appalachian` to write only the eight Laurel Gap maps (518,030 bytes together). Chromium revisions can change encoded bytes. The Alpine preview uses the existing [CC0 grass and Alps panorama](materials.md). Runtime materials load locally.

The [WebKit capture](../tools/village/proof.jpg) shows the station, church, platform detail and evening lighting. It uses the layout positions and seeds on a flat fitting board. To reproduce the views after reserving the local preview port, run the following commands from the repository root.

```sh
mkdir -p output/village
cp tools/village/study.html output/village/study.html
npm run dev -- --port 4283 --strictPort
```

Open `http://127.0.0.1:4283/output/village/study.html` at 1161 × 789 CSS pixels for the composite. Capture at JPEG quality 64. For individual views append `?view=cab`, `station`, `detail`, `evening`, `village`, `church`, `chalet`, `inn`, `shed` or `van` as the view value. The cab study places the lens 2.86 m above rail level on the platform road. These are stationary lighting and scale studies. A moving cab run, terrain joins and physical Safari and touch-device testing remain integration checks.

## Wintertal evening

Pass `createVillage(placements, true)` to build Wintertal. Omitting the flag or passing `false` preserves the summer models. Placement kinds, footprints, origins, lifts and clearance stay the same. Both seasons select eleven local maps. Wintertal substitutes `winter-prints.webp` for the summer lettering and shares the same finishes, light controls and disposal path. Use the existing `setNight(blend)` to bring up the warm holiday lamps.

The winter geometry follows the pitched roofs and dormers, with curled edges, thawed gaps over the tiles and groups of icicles under the gutter. The inn has a small roast chestnut stall to the right of the door as seen from the street. The station has a potted fir at the left end of the platform canopy and skis beside the luggage cart. The platform itself stays clear. All are static miniatures authored in this repository.

[The Wintertal proof](../tools/village/winter-proof.jpg) shows the evening station, day cab approach, market and inn on the same flat test board. Use the instructions above with `?winter=1` at 1161 × 789 CSS pixels and JPEG quality 74. Append `&view=frost`, `&view=market`, `&view=stern`, `&view=spruce`, `&view=skis`, `&view=toboggan` or a summer view name for individual studies. The 40-piece fitting board uses 208,565 triangles, 47 batches before culling and 15.22 MiB of geometry buffers with the winter flag. The finished route has its own geography and lighting.
