# Laurel Gap town buildings

The [K2 and K3](../../../docs/expansions/appalachian.md) depot, company houses, store and chapel are modelled in Blender by the scripts in this folder. Every shape, finish and letter is original. The pages under [References](#references) supplied dimensions and building practice only. No photograph or drawing from them is stored or shipped, and the railroad and the coal company are invented.

| Building | What is modelled |
| --- | --- |
| [Depot](depot.py) | A long brick waiting room under a slate hip, with the dispatcher's office above it and a glazed bay that looks down both tracks. Segmental arches in deep reveals, stone sills and keystones, brick dentils. A 36 m canopy with a boarded ceiling on curved timber brackets and stone corbels, nine shaded lamps, a double-faced clock and hanging name boards. Benches, trunks, milk cans, a hand truck, a notice board, a team dock and a stone stair behind |
| [Company house](house.py) | One plan in three versions. `HouseA` has a pyramid roof and a picket rail, `HouseB` a gable to the street and turned posts, and `HouseC` a long roof with crossed rails and a lean-to kitchen behind. Lapped clapboards, sagging tin, stone piers, stove wood, a rocking chair, a wash tub. [yard.py](yard.py) gives each version a yard: rail fences, a battened privy, washing on a line, more stove wood |
| [Store](store.py) | Two storeys of brick with a timber shop front, a recessed entry and stocked shelves behind plate glass. A plank porch under a tin roof, barrels and bushel baskets. The company's name runs along a stepped parapet |
| [Chapel](chapel.py) | A clapboard nave with pointed windows. Its bell tower has louvres, a slate broach spire and a cross. Stone steps with iron rails and a signboard on posts |

## Shell and parts

[shell.py](shell.py) and [frame.py](frame.py) hold what the buildings share: walls with openings, arches, sashes, cornices, slate hips, clapboards and tin. [joinery.py](../trackside/joinery.py) from the trackside pieces cuts the boards and pipes.

A building script builds a shell and calls `place(name, build, at, yaw, room=, lit=, light=)` for everything that repeats. Each part is built and baked once per level, with the shade averaged over up to six places where it stands. The packer lays the parts of a family end to end in one mesh and stores three tables in its extras:

| Table | Holds |
| --- | --- |
| `parts` | For each part its name, first point, points, first corner and corners |
| `places` | For each variant its copies: name, x, y, z, yaw, share of the average shade, and room (0 to 3, or 4 to 7 when lit) |
| `lights` | On the middle level, for each variant, what glows: position, facing (0, 0 for a lamp), half width and area |

`assembleTown` in [town.ts](../../../src/village/appalachian/town.ts) puts a whole building together from these, so it draws in one call.

Because the game reads the parts itself, the file keeps normals, places on the sheet and shades as small whole numbers in `_FACING`, `_SPOT` and `_SHADE`, which pack to about two thirds. [pack.mjs](pack.mjs) lists their steps. In `_SHADE` the last number is the kind of surface below, divided by 64.

## One sheet, one material

[trims.py](trims.py) paints a 2048 px sheet with the [brush](../trackside/brush.py) of the trackside pieces: brick, clapboards, trim, planks, tin, slate, paving, stone, four rooms behind glass, signs and bills. Colour, relief and roughness come from the same strokes in real units. The packed file has colour at 2048 px, relief at 1024 and roughness at 512, all as WebP.

Once a building is put together, vertex colour is baked shade times a tint. The top two bits of its 8-bit alpha say what a surface is:

| Alpha | Surface | RGB |
| --- | --- | --- |
| 0 | Bare: brick, stone, slate, tin, planks | Shade and tint |
| 64 | Paint, which takes the placement's own colour | The same |
| 128 | A lamp | Data: light by day, light by night, grey of the unlit glass |
| 192 | A window | Set by the game: lit or not, shade, and a number that sets the panes apart |

A window shows its room, mirrors the sky over a ragged line of trees, and glows after dusk when someone is home.

## Limits

Units are prototype metres, Y is up and +Z faces the line or the street. The depot's paving is at y = 0 and the ground 0.91 m below it. The canopy ends 8.9 m from the centre, the edge of the platform, and clears every train on either gauge.

| Triangles | Full | Middle | Far |
| --- | ---: | ---: | ---: |
| Depot | 110,127 | 23,297 | 8,182 |
| House, the largest | 21,354 | 3,999 | 1,419 |
| Store | 39,179 | 8,851 | 3,886 |
| Chapel | 30,782 | 7,406 | 2,672 |

A script stops the build when a level passes its `BUDGET`. The pair of files must stay under 2.6 MiB.

## Build from the repository root

Use Blender 5.2.1 LTS and the locked npm dependencies. On macOS, substitute `/Applications/Blender.app/Contents/MacOS/Blender` for `blender`. Run both steps twice and compare the printed SHA-256 values.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/scenery/town/build.py
node tools/scenery/town/pack.mjs
node --test test/town.test.ts test/coal-town.test.ts test/assets.test.ts
```

Add `-- --draft` for a quick look with fewer occlusion rays, and `--sizes` to list the triangles of every part. The packer needs all four buildings, so name one after `--` only to check its script. If a vertex count changes, copy the new one into `PIECE_COST` in [layout.ts](../../../src/library/layout.ts). The town test prints it.

## References

The project's [reference list](../../../docs/references.md) and the [look guide](../../../docs/expansions/laurelgap-look.md) describe the period in full.

- [Hinton C&O passenger depot](https://sah-archipedia.org/node/22759), SAH Archipedia: brick, segmental arches and deep canopies on heavy brackets
- [Lynch Historic District](https://en.wikipedia.org/wiki/Lynch_Historic_District): one house plan varied in small ways along terraces, with the store at the foot of the town
- [Farm Security Administration photographs](https://www.loc.gov/pictures/collection/fsa/), Library of Congress: porches, paint and piers in the coal camps of the 1930s
