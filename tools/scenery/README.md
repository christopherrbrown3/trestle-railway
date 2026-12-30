# Laurel Gap coal tipple

The [B6 model](../../docs/expansions/appalachian.md) is one fixed structure. Its riveted bents support two loading pockets, a picking floor, an inclined belt and a taller screen house. The corrugated iron, upper windows and open steelwork take cues from [Nuttallburg](https://www.nps.gov/neri/learn/historyculture/nuttallburg.htm). All geometry, finishes and lettering are original. The stock workshop supplies the engraving alphabet, fittings, primitives, vertex occlusion bake and glTF assembly.

## Fit and loading

Use the identity `Tipple` pivot at rail top, with the straight siding along X, Y up and the conveyor facing +Z. The model fits the 14 × 12 m site, rises 17.81 m above the rail and extends 0.80 m below it to seat the footings. Keep the track level across the site. All three levels leave the standard 2.6 m half-width clear up to 5.6 m. K3 owns snapping and the village loader.

Show one pair of meshes at a time. Start with `Tipple_Satin_Mid` and `Tipple_Glow_Mid` from `public/village/tipple.glb`. Select the `_Far` pair in the distance. Phones on Auto and all Economy views can stay on that file. For full detail, `tipple-detail.glb` repeats the pivot and supplies the two meshes without suffixes. Both files use meshopt, quantized normals and colours, and one mipmapped ETC1S sheet. The `Glow` material shares the colour map as an emissive mask. The bench varies its emissive intensity from 0 in daylight to 27 at night, multiplied by the warm glTF factor. There are no light nodes.

## Build from the repository root

Use Blender 5.2.1 LTS and the locked npm dependencies. On macOS, substitute `/Applications/Blender.app/Contents/MacOS/Blender` for `blender`. Run the build and pack steps twice and compare the printed SHA-256 values.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/scenery/build.py
node tools/scenery/pack.mjs
node --test test/assets.test.ts
npm run verify
```

The editable full scene and raw three-level export stay in `output/scenery/`. The packer writes just the two village GLBs. The asset test decodes each level, checks the named finishes and maps, tests whole triangles against the siding envelope, and compares outside extents every five degrees. The middle and far build limits of 7,000 and 3,000 triangles are local targets inside the 14,000-triangle B6 ceiling.

## Inspect privately

```sh
node tools/scenery/review.mjs webkit --standin
node tools/scenery/review.mjs webkit
node tools/scenery/review.mjs webkit --base
node scripts/review-shots.mjs webkit --world twin --label b6
```

The first three commands use the app's renderer and flat bench. They save images and camera records under `output/review/b6/<short-sha>/webkit/`. The stand-in is the current procedural village piece. The second command loads the actual GLBs with local Three.js decoders at 1600 × 1000 on Studio. The working and night views add a temporary straight section of rail and the B5 hopper for scale. The base check uses an 844 × 390 desktop viewport on Economy and verifies that the only model fetched is the base tipple. This is a loader fixture, independent of K3 and physical phone testing. The standard twin cameras check the existing scene, which has no tipple placement.

The [trackside pieces](trackside/README.md) have their own scripts and notes.

# Land kits

Five kits dress the ground of Appalachian land. Each is a list of named models at up to three levels: `Fern`, `Fern_Mid` and `Fern_Far`. They carry no textures. The game shades rock and masonry with the ground's own maps and beds, so a ledge matches the hill it lies in. [Laurel Gap](../../docs/laurelgap.md#how-the-land-is-dressed) says where each one goes.

| Kit | Source | What is in it | Ships as | Limit |
| --- | --- | --- | ---: | ---: |
| `rock` | [rock.py](rock.py) | six closed ledges, three that run on into the next and three with a broken end, two fallen blocks, two boulders, two patches of rubble and two of cobble | 165 KiB | 220 KiB |
| `portal` | [portal.py](portal.py) | the tunnel portal, stone by stone, with soot over the crown | 270 KiB | 420 KiB |
| `undergrowth` | [undergrowth.py](undergrowth.py) | broomsedge, grass, plumes of goldenrod, fern, bramble, leaves, sticks and loose ballast | 124 KiB | 160 KiB |
| `abutment` | [abutment.py](abutment.py) | a bridge abutment with stepped wing walls, two lifts to go below it and a footing for a trestle bent | 307 KiB | 330 KiB |
| `trestle` | [trestle.py](trestle.py) | the timbers, bolts and water barrel of a trestle, and a bumping post | 81 KiB | 90 KiB |

A ledge is closed all round, and its ends are lit as if nothing stood beside them. Where a course stops, the end then shows as stone and not as a black hole.

[land.py](land.py) holds what they share: repeatable random numbers, level reduction and the ambient light baked into the vertex colours. Each source file says what its vertex colours mean to the shader.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/scenery/kits.py -- rock portal undergrowth abutment trestle
node tools/scenery/pack-kits.mjs
node --test test/kits.test.ts
```

Add `--sheet` to the first command to render every model to `output/scenery/`. The packer prints the size, triangles and SHA-256 of each file, which come out the same on every build. `test/kits.test.ts` holds the triangle budget of every model and level.
