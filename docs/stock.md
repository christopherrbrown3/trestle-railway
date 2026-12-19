# Rolling stock

![No. 614 and three coaches on the Lichtensee viaduct, with cab, dusk, roof, coupling and passenger views](../tools/stock/review.jpg)

Trestle Bergbahn No. 614 is a double-cab electric with a raised front collector and a stowed rear collector. B 214 is an eight-bay second-class coach. Each coach shows one of two groups of five seated figures. The geometry, lettering, crest, instrument artwork, figures, patina and light maps are original project assets. The models embed every map they use. The review sheet also shows the project's [CC0 landscape materials](materials.md).

## Wintertal freight

![No. 241, G 412 and R 126 on the Lichtensee viaduct with cab, wagon, coupling and log details](../tools/stock/freight-review.jpg)

No. 241 has a raised driver's cab, a short nose, twin roof fans and three lamps at each end. G 412 carries a closed sliding door on rollers over larch boards. R 126 carries fourteen spruce trunks on four bolsters, with chocks, stakes and four straps. All three models, their markings and the seeded [wood textures](../tools/stock/timber.py) are original project assets. No third-party vehicle files, logos, fonts or texture downloads are required.

## Rebuild

Use Blender 5.2.1 LTS with its built-in Python, NumPy and glTF exporter. Run from the repository root with the development dependencies installed. Blender and the Node packer run offline.

### Three authored levels

Start with a preview. These commands write only under ignored `output/stock/`.

```sh
/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup \
  --python-exit-code 1 --python tools/stock/build.py -- northern daycoach --fast
npm run stock:pack -- --preview northern daycoach
```

The same path supports `northerntender`, `observation`, `widecab` and `hopper`. Each author builds Full, Mid and Far separately and checks the rig and budgets. The combined raw GLB contains one pivot tree, the three sets of mesh children and embedded PNGs. For the coaches and widecab, the packer binds the Boards map to the middle lettering only. Full lettering uses geometry. The coaches' Interior finish keeps the lighting ramp on UV1.

Build `hopper` once for both stock rows. The empty car hides the `Load` pivot. The hopper's three PNGs stay unbound until packing because Far uses the same finishes without maps or UVs. Full shares Tinplate between the body and coal. Mid uses Boards for the printed body and Tinplate for the coal. Both levels use Relief on those two draws. The black finish and white marks share one body draw with a neutral Enamel multiplier.

Omit `--fast` for baked inputs in `output/stock/raw/` and editable scenes in `output/stock/`, `middle/` and `far/`. Omit `--preview` on the packer **only when replacing the selected pairs in `public/stock/`**. With no ids the packer uses every GLB in the chosen raw directory. Each base contains Mid and Far, each detail contains Full, and both repeat all named pivots and markers.

Run `npm run stock:pack:fixture` for the synthetic two-build check. For replacement assets compare SHA-256 across two baked builds, then run `node --test test/rig.test.ts test/vehicles.test.ts` and `node scripts/stock-stats.mjs`.

### Other rebuild paths

The individual authors linked below also accept `-- --raw` for the combined export. Without that flag the Northern, tender, coaches and widecab retain their direct packaging workflow and separate encoder requirements. The hopper always uses the Node packer. The five single-level Swiss models from `build.py` go into `output/stock/single/` (or `preview/single/` with `--fast`). They do not enter the three-level packer.

The sources in [tools/stock](../tools/stock/) use the [shared scale](architecture.md). Author in prototype metres with +X forward, +Y up and +Z right. The exporter converts to Blender axes and back at the glTF boundary. Keep vehicle lengths and pivot separation in sync with [STOCK](../src/rail/types.ts). The shoe reaches the nominal 5 m contact wire.

| Asset | Length | Pivot spacing | GLB | Visible mesh triangles |
| --- | ---: | ---: | ---: | ---: |
| electric.glb | 12 m | 6.6 m | 2.06 MiB | 39,544 |
| coach.glb | 15 m | 10 m | 1.36 MiB | 19,893 or 19,953 |
| diesel.glb | 10 m | 5.4 m | 1.50 MiB | 30,194 |
| boxcar.glb | 10 m | 5.6 m | 1.10 MiB | 14,574 |
| flatbed.glb | 11 m | 6.4 m | 1.37 MiB | 15,869 |
| [northern.glb](../tools/stock/northern.py) · RHRR 917 · full, middle, far | 19.20 m | 5.91 m | 1.46 MiB base + 3.19 MiB detail | 155,927 / 44,885 / 9,995 |
| [northerntender.glb](../tools/stock/northerntender.py) · [northern_levels.py](../tools/stock/northern_levels.py) | 14.07 m | 8.30 m | 0.52 MiB base + 1.22 MiB detail | 60,698 / 13,829 / 2,993 |
| widecab.glb · RHRR 515 · [widecab.py](../tools/stock/widecab.py) | 22.30 m | 17.45 m (pins 0.20 m outboard of the middle axles) | 1.00 MiB base + 2.71 MiB detail | 135,083 / 35,087 / 7,953 |
| [daycoach.glb](../tools/stock/daycoach.py) · RHRR 1501 / 1502 · number changes with the passenger group | 25.90 m | 18.10 m | 0.52 MiB base + 2.38 MiB detail | 84,668 or 84,672 / 14,660 / 3,276 |
| [observation.glb](../tools/stock/observation.py) · RHRR 1590 Laurel Gap · [passenger_levels.py](../tools/stock/passenger_levels.py) | 25.90 m | 18.10 m | 0.58 MiB base + 2.43 MiB detail | 87,519 or 87,459 / 16,758 / 3,915 |
| [hopper.glb](../tools/stock/hopper.py) · RHRR 3001 · `emptyhopper` hides `Load` · [hopper_levels.py](../tools/stock/hopper_levels.py) | 15.50 m | 11.00 m | 0.41 MiB base + 0.80 MiB detail | Loaded 29,386 / 9,760 / 1,992 · empty 25,718 / 8,080 / 1,880 |

The counts exclude three optional headlamp sprites. Both passenger arrangements reside in the coach GLB. The adapter shows one at a time. Finish batches share geometry across cars and link the two bogies. The procedural weathering map combines fine pits, broad stains and rain trails. A local ray bake adds occlusion. An embedded emission ramp preserves directional shading on the coach seats and figures as the lights dim.

## Operating a vehicle

[loadVehicle](../src/stock/index.ts) loads `electric`, `coach`, `diesel`, `boxcar` or `flatbed` from the local Vite base. Call it once per car. It coalesces concurrent downloads. Add each model's `root` to the scene at identity, then drive the model with [rail poses](rail.md).

```ts
const poses = trainPoses(graph, train)
models.forEach((model, index) => {
  const { front, rear } = poses[index]
  model.pose(front, rear, signedTravelMetres)
  model.setSpeed(train.speed)
  model.setControls(train, elapsedSeconds)
  model.setLights(train.lights, train.direction, index === models.length - 1, index === 0)
  model.setInterior(0.16 + 0.8 * sky.night)
})
```

- Accumulate signed travel in metres. Both pivot tangents point toward the nose even while reversing. The body follows the chord and each bogie follows its own tangent. Axle height supplies the rolling radius.
- Call `setColor(train.color)` on a livery change and `setPassengers(index)` when forming the consist. Default enamel is `#b72724` for the passenger set and `#19466a` on the diesel. On the wagons, repainting changes the plaques and flatbed stakes while preserving wood and lettering.
- Only the outer ends of a consist carry running lights. A driving end shows white, a trailing vehicle red. When a train pushes its cars, the renderer moves the projected light to the outermost car. Single locomotives use the selected headlamps.
- Use `model.eye.getWorldPosition(target)` after posing. No. 614 uses a local eye at (4.287, 2.726, 0.48). The capture looks toward local (8.787, 2.03, 0.31) with a 60° vertical field of view. The speedometer reads absolute speed up to 90 km/h. The brake demand drives the two pressure gauges with a fill and release delay. The gauges approximate the effort for the driver. No pneumatic system is simulated. The odometer, centre toggle and wipers remain fixed.
- For No. 241 the corresponding local eye and target are (1.66, 2.972, 0.48) and (6.16, 2.276, 0.31). The exhaust outlet is at (−0.406, 3.62, 0). Wipers and fans are fixed, as are the wagon door and cargo.
- Call `model.dispose()` when removing a car. It detaches the root and frees the shared geometry and textures once the last instance is gone.

## Review conditions

The sheet combines 1440 × 900 headless Chrome 158 captures on an Apple M2 MacBook Air, with the project's WebGL 2 Studio renderer. A local harness loaded the Lichtensee graph, forest, terrain, viaduct, catenary and actual stock. The locomotive starts at 60 m on the viaduct. The main view looks from body coordinates (18.44, 6.767, 13.088) toward (−1.634, 2.235, 0) with a 25° vertical field of view. The sky settings are 0.19 and 1.45. The harness omits the app controls and village. A separate 1366 × 850 Playwright WebKit capture checked the same crossing. Native Safari and physical mobile devices remain untested here.

The freight sheet uses the same Chrome, hardware and Studio scene with the contact wire disabled. The 1104 × 690 exterior views and 1440 × 900 cab view show the three freight assets on Lichtensee. The main shot looks from (14.95, 5.68, 11.063) toward (−0.722, 2.154, 0) at 25°. The total new GLB payload is 4,160,164 bytes. This harness does not cover Wintertal layout integration.

The stock tests parse the shipped GLBs in Node, replacing only PNG decoding. Browser inspection covers decoded textures and reflections. The pantographs, wipers and figures are fixed. Couplers use the rail engine's nominal spacing without moving drawgear.

## Working instrument panel

![The active electric cab at night](gallery/cab-night.jpg)

The six domed indicator lenses are separate Blender parts. R, 0 and V respond to the reverser and power. BAT shows supply, LAMP follows the light switch and P shows a held brake. A small warm source in the cab picks out the brass rims and switches. A Playwright WebKit 27.2 capture on an M2 at 1366 × 850 shows the development renderer at full night with the lamps on. The earlier review sheets above show the original instrument panel.
