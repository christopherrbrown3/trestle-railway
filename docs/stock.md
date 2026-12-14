# Rolling stock

![No. 614 and three coaches on the Lichtensee viaduct, with cab, dusk, roof, coupling and passenger views](../tools/stock/review.jpg)

Trestle Bergbahn No. 614 is a double-cab electric with a raised front collector and a stowed rear collector. B 214 is an eight-bay second-class coach. Each coach shows one of two groups of five seated figures. The geometry, lettering, crest, instrument artwork, figures, patina and light maps are original private project assets. The models embed every map they use. The review sheet also shows the project's [CC0 landscape materials](materials.md).

## Rebuild

Use Blender 5.2.1 LTS with its built-in Python, NumPy and glTF exporter. Run from the repository root in an isolated process.

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python-exit-code 1 --python tools/stock/build.py
node --test test/vehicles.test.ts
```

The generator writes editable scenes to ignored `output/stock/` and browser models to `public/stock/`. Append `-- electric` or `-- coach` to build one. An optional `--fast` argument skips the occlusion bake and editable scene save for local previews. Run the full build again before committing. Two full builds on the same M2 Mac produced identical GLBs. An exporter change may affect the bytes.

The sources in [tools/stock](../tools/stock/) use the [shared scale](architecture.md). Author in prototype metres with +X forward, +Y up and +Z right. The exporter converts to Blender axes and back at the glTF boundary. Keep vehicle lengths and pivot separation in sync with [STOCK](../src/rail/types.ts). The shoe reaches the nominal 5 m contact wire.

| Asset | Length | Pivot spacing | GLB | Visible mesh triangles |
| --- | ---: | ---: | ---: | ---: |
| electric.glb | 12 m | 6.6 m | 1.97 MiB | 37,308 |
| coach.glb | 15 m | 10 m | 1.36 MiB | 19,893 or 19,953 |

The counts exclude three optional headlamp sprites. Both passenger arrangements reside in the coach GLB. The adapter shows one at a time. Finish batches share geometry across cars and link the two bogies. The procedural weathering map combines fine pits, broad stains and rain trails. A local ray bake adds occlusion. An embedded emission ramp preserves directional shading on the coach seats and figures as the lights dim.

## Operating a vehicle

[loadVehicle](../src/stock/index.ts) loads `electric` or `coach` from the local Vite base. Call it once per car. It coalesces concurrent downloads. Add each model's `root` to the scene at identity, then drive the model with [rail poses](rail.md).

```ts
const poses = trainPoses(graph, train)
models.forEach((model, index) => {
  const { front, rear } = poses[index]
  model.pose(front, rear, signedTravelMetres)
  model.setSpeed(train.speed)
  model.setLights(train.lights, train.direction, index === models.length - 1)
  model.setInterior(0.16 + 0.8 * sky.night)
})
```

- Accumulate signed travel in metres. Both pivot tangents point toward the nose even while reversing. The body follows the chord and each bogie follows its own tangent. Axle height supplies the rolling radius.
- Call `setColor(train.color)` on a livery change and `setPassengers(index)` when forming the consist. The default enamel is `#b72724`. A custom colour leaves the trim and lettering intact.
- The locomotive shows three warm lamps at the selected end. The last coach's rear markers use the tail flag. Lamp halos and cabin light are visual effects. Any projected beam belongs to the scene renderer.
- Use `model.eye.getWorldPosition(target)` after posing. The driver's eye is at local (4.287, 2.726, 0.48). The capture looks toward local (8.787, 2.03, 0.31) with a 60° vertical field of view. The speedometer reads absolute speed up to 90 km/h. Pressure gauges and odometer markings are decorative.
- Call `model.dispose()` when removing a car. It detaches the root and frees the shared geometry and textures once the last instance is gone.

## Review conditions

The sheet combines 1440 × 900 headless Chrome 158 captures on an Apple M2 MacBook Air, with the project's WebGL 2 Studio renderer. A local harness loaded the Lichtensee graph, forest, terrain, viaduct, catenary and actual stock. The locomotive starts at 60 m on the viaduct. The main view looks from body coordinates (18.44, 6.767, 13.088) toward (−1.634, 2.235, 0) with a 25° vertical field of view. The sky settings are 0.19 and 1.45. The harness omits the app controls and village. A separate 1366 × 850 Playwright WebKit capture checked the same crossing. Native Safari and physical mobile devices remain untested here.

The stock tests parse the shipped GLBs in Node, replacing only PNG decoding. Browser inspection covers decoded textures and reflections. The pantographs, wipers and figures are fixed. Couplers use the rail engine's nominal spacing without moving drawgear.
