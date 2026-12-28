# Laurel Gap trackside pieces

The [K4](../../../docs/expansions/appalachian.md) water tank, searchlight signal, crossing sign and mail cart are modelled in Blender by the scripts in this folder. Every shape, finish and letter is original. The pages under [References](#references) supplied dimensions and working parts only. No photograph or drawing from them is stored or shipped.

| Piece | What is modelled |
| --- | --- |
| [Water tank](tank.py) | A tub of 144 tapered staves, 6.1 m across, gripped by eleven hoops with draw lugs. Twelve posts with sway planks and tie rods stand on worn concrete footings. Boarded conical roof, ladder, float gauge, boxed riser, valve rope, and a spout on chains with a counterweight. A shaded lamp hangs over the valve |
| [Signal](searchlight.py) | Two searchlight heads with black backgrounds and deep hoods on a rusting pipe mast, a grated platform, a ladder, a finial, and a relay case numbered 382 |
| [Crossing sign](crossbuck.py) | Crossed boards lettered on both faces, spaced off a creosoted post, over a STOP LOOK LISTEN board |
| [Mail cart](mailcart.py) | A planked bed on spoked iron wheels with a steering front axle, stake ends and a folded tongue. It carries mail sacks, a pouch, bundled newspapers and a crate |

## Fit

Units are prototype metres, Y is up and +Z faces the line. Each piece stands on its own origin at ground level. The tank's raised spout ends on the edge of its 7.2 × 9.6 m footprint, 6.1 m above the rail when the footprint touches the clearance line. The editor keeps footprints 2.6 m from the centre line on both gauges, so a passing Northern, 1.7 m to its side and 4.88 m tall, clears the lip by 0.9 m sideways and 1.2 m in height. The signal's heads look along +X, turned 12° toward the line.

| Triangles | Full | Middle | Far |
| --- | ---: | ---: | ---: |
| Water tank | 50,261 | 3,958 | 1,484 |
| Signal | 10,486 | 740 | 262 |
| Crossing sign | 1,198 | 114 | 82 |
| Mail cart | 16,394 | 772 | 68 |

[trackside.ts](../../../src/village/appalachian/trackside.ts) picks the levels and draws all copies of a piece as instances. The outline of the middle level stays within 2 cm of the full one, and of the far level within 10 cm.

## One sheet, one material

[trims.py](trims.py) paints a 2048 px sheet for all four pieces with [brush.py](brush.py): colour, relief and roughness from the same strokes, in real units. [joinery.py](joinery.py) cuts every board, pipe and plate from its strip, so grain runs along a beam and rust runs down a wall. Oswald letters are filled from their outlines in Blender. `Color` keeps the full size. `Relief` and `Surface` (roughness in green) are half of that, and the base file has every map at half size again. The packer stores them as WebP.

One material, `Satin`, covers everything, so each piece is one draw and all four share one shader program. Vertex colour carries what the maps cannot. The top two bits of its 8-bit alpha say what a surface is:

| Alpha | Surface | RGB | Low six bits of alpha |
| --- | --- | --- | --- |
| 0 | Bare wood, iron, concrete or cloth | Baked shade times a tint for each board | How openly it sees the tank's work lamp, 0 to 63 |
| 64 | Paint, which takes the placement's own shade | The same | The same |
| 128 | A lamp | Data: light by day, light by night, grey of the unlit glass | 0 |
| 192 | A lamp in the placement's aspect colour | The same data | 0 |

`SignalUpper`, `SignalLower` and `TankLamp` are empty nodes at the lamps, with +Z along the beam. The game hangs a halo at each one after dark. A new marker also needs a row in `lamps` in `trackside.ts`. The work light shines from `TankLamp`: Blender traces what it reaches, and the shader adds the falloff, the shade's edge and the relief of the wood for each pixel. So it looks the same on the coarser levels.

## Build from the repository root

Use Blender 5.2.1 LTS and the locked npm dependencies. On macOS, substitute `/Applications/Blender.app/Contents/MacOS/Blender` for `blender`. On an M2 a full build takes about 20 seconds and packing 30. Run both steps twice and compare the printed SHA-256 values.

```sh
blender --background --factory-startup --python-exit-code 1 --python tools/scenery/trackside/build.py
node tools/scenery/trackside/pack.mjs
node --test test/trackside.test.ts test/assets.test.ts
```

Add `-- --draft` to the first command and `--draft` to the second for a quick look with fewer occlusion rays. Piece names after `--` build only those. The editable scene with its materials, `trackside.blend`, and the raw export stay in `output/scenery/`. The packer writes `trackside.glb` with the middle and far levels and `trackside-detail.glb` with the full one into `public/village/`. If a vertex count changes, copy the new one into `PIECE_COST` in [layout.ts](../../../src/library/layout.ts). The test prints it.

## References

- [Water stations](https://www.catskillarchive.com/rrextra/rswatst.Html), an 1897 engineering text at the Catskill Archive: the taper that lets hoops drive tight, their lugs, the braced frame, joists that stop short of the staves, and a hinged spout held up by a weight on a chain over sheaves
- [A Pennsylvania Railroad tank](https://www.e-rara.ch/zut/content/pagetext/31998710), in a handbook at e-rara: 3 in staves and the number of hoops
- [Style H searchlight signals](https://emdx.org/rail/signaux/SignalNain/USS-U5034/index.html), Union Switch & Signal U-5034: the 8⅜ in lens and the parts of the case
- [Signal masts](http://www.integratedsignalsystems.com/signals/masts/), Integrated Signal Systems: 16 to 18 ft from the base to the top head
- [Baggage cart 1966.0262](https://collection.ingenium.ca/en/id/1966.0262.001), Ingenium: overall size
