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

The same path supports `northerntender`, `observation`, `widecab` and `hopper`. Each author builds Full, Mid and Far separately and checks the rig and budgets. The combined raw GLB contains one pivot tree, the three sets of mesh children and embedded PNGs. For the coaches and widecab, the packer binds the Boards map to the middle lettering only. Full lettering uses geometry. The three cars carry one 1024 px Boards sheet between them, with a quarter each, so the game holds one texture for all three. Packing any of them therefore needs the raw GLBs of all three in the same folder, and a change to one car's lettering means packing all three again. The coaches' Interior finish keeps the lighting ramp on UV1.

Build `hopper` once for both stock rows. The empty car hides the `Load` pivot. The hopper's PNGs stay unbound until packing because Far uses the same finishes without maps or UVs. Full and Mid share Tinplate, prints included, between the body and coal, and use Relief on those two draws. The packer drops the raw file's half-size Boards. The body's sheet is what lies on the paint: chalk and coal dust, rust, rain streaks and the white lettering, with the shade of the ribs. Its alpha, and the alpha of the vertex colours, say how much of the livery still shows through. [finish.ts](../src/stock/finish.ts) lays that sheet over the livery, so dirt and lettering keep their own colour on a black car and on a repainted one. Far has the vertex alpha alone. The packer rounds the hopper's positions to half a millimetre and its UVs to a quarter of a texel, which packs its geometry a third smaller. `test/rig.test.ts` holds every stock file to its byte cap in the plan.

Omit `--fast` for baked inputs in `output/stock/raw/` and editable scenes in `output/stock/`, `middle/` and `far/`. Omit `--preview` on the packer **only when replacing the selected pairs in `public/stock/`**. With no ids the packer uses every GLB in the chosen raw directory. Each base contains Mid and Far, each detail contains Full, and both repeat all named pivots and markers.

Run `npm run stock:pack:fixture` for the synthetic two-build check. For replacement assets compare SHA-256 across two baked builds, then run `node --test test/rig.test.ts test/vehicles.test.ts` and `node scripts/stock-stats.mjs`.

### Other rebuild paths

The individual authors linked below also accept `-- --raw` for the combined export. Without that flag the Northern, tender, coaches and widecab retain their direct packaging workflow and separate encoder requirements. The hopper always uses the Node packer. The five single-level Swiss models from `build.py` go into `output/stock/single/` (or `preview/single/` with `--fast`). They do not enter the three-level packer. `npm run stock:pack:single` writes them to `public/stock/`, or name ids after `--` to replace only those. It compresses the meshes losslessly: every number, index and PNG decodes as Blender exported it.

The sources in [tools/stock](../tools/stock/) use the [shared scale](architecture.md). Author in prototype metres with +X forward, +Y up and +Z right. The exporter converts to Blender axes and back at the glTF boundary. Keep vehicle lengths and pivot separation in sync with [STOCK](../src/rail/types.ts). The shoe reaches the nominal 5 m contact wire.

| Asset | Length | Pivot spacing | GLB | Visible mesh triangles |
| --- | ---: | ---: | ---: | ---: |
| electric.glb | 12 m | 6.6 m | 1.06 MiB | 39,544 |
| coach.glb | 15 m | 10 m | 0.65 MiB | 19,893 or 19,953 |
| diesel.glb | 10 m | 5.4 m | 0.77 MiB | 30,194 |
| boxcar.glb | 10 m | 5.6 m | 0.64 MiB | 14,574 |
| flatbed.glb | 11 m | 6.4 m | 0.99 MiB | 15,869 |
| [northern.glb](../tools/stock/northern.py) · RHRR 917 · full, middle, far | 19.20 m | 5.91 m | 1.37 MiB base + 3.07 MiB detail | 163,749 / 45,891 / 9,995 |
| [northerntender.glb](../tools/stock/northerntender.py) · [northern_levels.py](../tools/stock/northern_levels.py) | 14.07 m | 8.30 m | 0.52 MiB base + 1.22 MiB detail | 60,698 / 13,829 / 2,993 |
| widecab.glb · RHRR 515 · [widecab.py](../tools/stock/widecab.py) | 22.30 m | 17.45 m (pins 0.20 m outboard of the middle axles) | 1.00 MiB base + 2.71 MiB detail | 135,083 / 35,019 / 7,953 |
| [daycoach.glb](../tools/stock/daycoach.py) · RHRR 1501 / 1502 · number changes with the passenger group | 25.90 m | 18.10 m | 0.52 MiB base + 2.38 MiB detail | 84,668 or 84,672 / 14,660 / 3,276 |
| [observation.glb](../tools/stock/observation.py) · RHRR 1590 Laurel Gap · [passenger_levels.py](../tools/stock/passenger_levels.py) | 25.90 m | 18.10 m | 0.58 MiB base + 2.43 MiB detail | 87,519 or 87,459 / 16,758 / 3,915 |
| [hopper.glb](../tools/stock/hopper.py) · RHRR 3001 to 3006, in turn along the train · [original chalk and paint](../tools/stock/hopper_marks.py) share the last digit's atlas step on Full and Mid · `emptyhopper` hides `Load` · [hopper_levels.py](../tools/stock/hopper_levels.py) | 15.50 m | 11.00 m | 0.29 MiB base + 0.72 MiB detail | Loaded 29,378 / 9,752 / 1,992 · empty 25,710 / 8,072 / 1,880 |

The counts exclude three optional headlamp sprites. Both passenger arrangements reside in the coach GLB. The adapter shows one at a time. Finish batches share geometry across cars and link the two bogies. The procedural weathering map combines fine pits, broad stains and rain trails. A local ray bake adds occlusion. Parts that swing past each other, such as the Northern's yoke and bell cranks, take none from one another. An embedded emission ramp preserves directional shading on the coach seats and figures as the lights dim.

The American cabs' dials read in mph and psi at the full and middle levels. The Northern numbers the speedometer every 20 mph at both levels and keeps the fine ticks on the full dial. Its copper riser and shutoff wheel share the cab finishes. The middle faces have larger figures in bolder strokes for a phone, and the Northern's leave off the glass. Its middle cab lining shares the `Instruments` draw with the dials, so its base file has no `Interior` mesh. The packer allows that for the Northern alone.

## Operating a vehicle

[loadVehicle](../src/stock/index.ts) loads any vehicle id from the local Vite base. A vehicle that names another `model` in `STOCK` loads that file, so `emptyhopper` loads `hopper.glb` and hides its `Load`. Call it once per car. It coalesces concurrent downloads. Add each model's `root` to the scene at identity, call `setGauge` with the layout's gauge, then drive the model with [rail poses](rail.md).

Every model loads through `gltf` in [loader.ts](../src/stock/loader.ts), the one decoder-ready GLTF loader the app shares. The railway also hands it to the village, which loads B6's coal tipple through it. Every train is meshopt compressed, so the decoder, which carries its WebAssembly inside its script and decodes on the main thread, comes with the renderer. The first file with KTX2 maps brings in [decoders.ts](../src/stock/decoders.ts) as a separate script. The BasisU transcoder runs in `public/basis/basis_worker.js`, a same-origin worker file, never a `blob:` URL. If its worker fails, the maps waiting on it fail, and the next map starts fresh workers. `node scripts/basis.mjs` copies the transcoder from the pinned three into `public/basis/` and writes that worker, and `test/decoders.test.ts` checks the copies. The page's Content-Security-Policy allows only that: `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'` (plan D9). The Node tests read the packed files with three's meshopt decoder and stand-in maps, in `test/fixtures/glb.ts`.

### Detail levels

A base file with `_Mid` and `_Far` meshes has a detail file beside it with the full level (plan 2.7.1). [LevelPicker](../src/stock/levels.ts) picks a level for every car once a frame, after the poses and the camera (plan 2.7.2).

- **Size.** p is the car's length in device pixels at its centre. Full from 520 px, middle from 110 px, far below. A car moves finer at 1.1 times a threshold and coarser at the threshold over 1.1, and a car on screen changes level at most once every 0.5 s. A camera cut (a new view or a jump of more than 10 m), a new setting or a new layout picks again at once. A switch made off screen does not hold the car when it comes back into view.
- **Allowance.** Studio and Fine allow full and hold 1,200,000 triangles and 500 draw calls of stock on screen. Auto allows full on a laptop, desktop or tablet with 750,000 and 400. A phone (a coarse pointer and a shorter screen side under 600 CSS px), Auto while its adaptive resolution is at 0.85 or lower, and Economy all stop at middle with 150,000 and 160. Cars on screen are counted from the largest down, and each drops a level at a time while the running totals would pass the limit, with far as the floor.
- **Special cases.** In the cab view the driven locomotive takes the highest level allowed. A car outside the view only casts a shadow and draws far, or middle within 60 m.
- **Detail files.** Where full is allowed, the detail files of the layout's vehicles load after the layout's first picture, one at a time, the largest car on screen first. Phones and Economy never fetch one. Until a detail file arrives the middle level stands in. On arrival every car of the model grafts each full mesh onto the pivot of the same name, and every level samples the detail file's full-size maps in place of the base file's half-size copies, so shading does not jump. A detail file that fails, or has not arrived after two minutes, leaves the middle level and a console warning, never the error sheet, and the next model's file loads.
- **One draw a finish.** `loadVehicle` hands every standard-gauge file to [bundle](../src/stock/bundle.ts), which merges all the meshes of a finish at one level into a single mesh, with one set of buffers for the level. Each vertex carries the number of its part in a `rig` attribute, and the vertex shader moves it by that part's pose. `Rigging` reads the poses from the pivots each frame, so the rig, the gauge warp and the markers work as they do without it. A coach's two seating groups and a hopper's load keep draws of their own, because they can be hidden. One mesh a level casts the whole car's shadow in one draw. A file that wasn't packed, or that moves more than 48 parts, is refused. The five Swiss models are drawn as authored.
- **Shared maps.** The loader keeps one GPU copy of an identical map found in two packed files, such as the Tinplate of the Northern and its tender. Lamp halos, contact shadows, ashpan glow and trackside flares are views of one small sheet in [soft.ts](../src/stock/soft.ts). It is white where a finish without a map of its own reads it, so that finish can use the program of the finishes with one.
- **Materials.** Each car copies the source materials it paints, lights or warps, one copy for each source material rather than for each finish, because the files bind different maps under one finish name. Its livery, lamps, interior and warp reach every level.

```ts
models.forEach((model) => model.setGauge(layout.gauge ?? 'metre'))
const poses = trainPoses(graph, train)
models.forEach((model, index) => {
  const { front, rear, trucks } = poses[index]
  model.pose(front, rear, signedTravelMetres, trucks)
  model.setSpeed(train.speed)
  model.setControls(train, elapsedSeconds)
  model.setLights(train.lights, train.direction, index === models.length - 1, index === 0)
  model.setInterior(0.16 + 0.8 * sky.night)
})
```

- Accumulate signed travel in metres. Both pivot tangents point toward the nose even while reversing. The body follows the chord and each bogie follows its own tangent. Axle height supplies the rolling radius for every axle from A to C, each driver and the pilot and trailing axles.
- Lamp markers are optional. Each `FrontLamp` and `RearLamp` marker that a model has carries a halo, which shows on a white driving end. The Swiss jewelled panel runs only in cabs that have it.
- Call `setColor(train.color)` on a livery change and `setPassengers(index)` when forming the consist. Default enamel is `#b72724` for the passenger set and `#19466a` on the diesel. On the wagons, repainting changes the plaques and flatbed stakes while preserving wood and lettering.
- Only the outer ends of a consist carry running lights. A driving end shows white, a trailing vehicle red. When a train pushes its cars, the renderer moves the projected light to the outermost car. Single locomotives use the selected headlamps.
- Use `model.eye.getWorldPosition(target)` after posing. No. 614 uses a local eye at (4.287, 2.726, 0.48). The capture looks toward local (8.787, 2.03, 0.31) with a 60° vertical field of view. The speedometer reads absolute speed up to 90 km/h. The brake demand drives the two pressure gauges with a fill and release delay. The gauges approximate the effort for the driver. No pneumatic system is simulated. The odometer, centre toggle and wipers remain fixed.
- For No. 241 the corresponding local eye and target are (1.66, 2.972, 0.48) and (6.16, 2.276, 0.31). The exhaust outlet is at (−0.406, 3.62, 0). Wipers and fans are fixed, as are the wagon door and cargo.
- Call `model.dispose()` when removing a car. It detaches the root and frees the shared geometry and textures once the last instance is gone.

## Steam rig and running gear

The [plan](expansions/appalachian.md#24-nodes) names every node of the steam rig. No. 917 runs on it.

- **Frame.** `FrontBogie` and `RearBogie` are empty pivots at the first and last driving axles. The body hangs between them like any other vehicle. The four drivers turn with travel in the frame. `PilotTruck` and `TrailingTruck` take the extra truck samples of `trainPoses`. Without samples they ride rigidly under the body.
- **Rods.** [SteamGear](../src/stock/steam.ts) reads the rest pose of the file once. It takes the crank and return-crank pins on the main driver, each link's length from its `<Part>End`, the height of the crosshead guides, the yoke and bell crank pivots and the valve stem's height. Each frame it turns those with the main driver. The side rods translate with the crank pin and never rotate. The main rods turn to keep their small end on the crossheads, which slide on their guides. Every pin meets within 1 mm in every gear, and the right side leads the left by a quarter turn.
- **Baker valve gear.** The return crank rocks the connecting link (`ExpansionLink`) through the eccentric rod. Swing links hang the link's middle pin (`ExpansionLinkRDie`) from the reverse yoke, and its top turns the bell crank, whose long arm works the radius rod. The combination lever adds the crosshead's motion through the union link and slides the valve stem. The model rests in mid gear, where the yoke's hanger pin lines up with the bell crank's joint, so the crank stands still and the valve gets lap and lead alone.
- **Reverser.** `setControls` passes the train's direction to the gear. The power reverse throws `ReverseYoke` 24° ahead of mid gear for forward and 24° behind it for reverse, in 1.6 seconds from end to end, and `ReachRod` follows it from the cab. A new model takes its gear at once. The valve travels about 21 cm in forward gear and 16 cm in back gear, and the lead stays constant. The yoke turns by angle only, so a later cutoff control can set any gear between.
- **Levels.** The rig drives pivots only and never a mesh, so it moves whichever level hangs meshes under them. The far level keeps every valve-gear pivot without meshes. `setLevel('full' | 'middle' | 'far')` shows one level and falls back to the finest one loaded. A new model shows its finest level. A single-level file shows its one level at every setting. `adopt(mesh)` gives a mesh grafted onto one of the car's pivots the car's own finishes and warp, so a detail level loaded later follows the rails too. The [level picker](#detail-levels) picks the level for each car.

### Running gear on any gauge

Each car follows the rails of its layout. `setGauge(gauge)` sets k = G/g and Δ = (G − g)/2 for a model built for gauge g on a layout of gauge G. In the vertex shader of the car's `Chassis` material, a vertex at |z| ≤ g/2 moves to z·k and one beyond moves out by Δ. Treads land on the rails, and axles and bolsters stretch. Side frames, axleboxes and cylinders move rigidly. Only the inner halves of the wheels change thickness, out of sight behind the rails.

Each car clones its `Chassis` material and gives its shadow depth material the same warp and uniform. Every car shares one shader program, so the old and new layouts can overlap during a switch with no extra draw calls. The rods, crossheads and valve gear move by ±Δ on their own pivots. The crank and return-crank markers and the cylinder cocks move with them. `warpZ` in the same module applies the warp on the CPU.

On metre gauge No. 917's running gear draws in by 21.75 cm on each side. On standard gauge the Swiss bogies spread by the same amount. The bodies keep their full size on every layout.

## Review conditions

The sheet combines 1440 × 900 headless Chrome 158 captures on an Apple M2 MacBook Air, with the project's WebGL 2 Studio renderer. A local harness loaded the Lichtensee graph, forest, terrain, viaduct, catenary and actual stock. The locomotive starts at 60 m on the viaduct. The main view looks from body coordinates (18.44, 6.767, 13.088) toward (−1.634, 2.235, 0) with a 25° vertical field of view. The sky settings are 0.19 and 1.45. The harness omits the app controls and village. A separate 1366 × 850 Playwright WebKit capture checked the same crossing. Native Safari and physical mobile devices remain untested here.

The freight sheet uses the same Chrome, hardware and Studio scene with the contact wire disabled. The 1104 × 690 exterior views and 1440 × 900 cab view show the three freight assets on Lichtensee. The main shot looks from (14.95, 5.68, 11.063) toward (−0.722, 2.154, 0) at 25°. The total new GLB payload is 4,160,164 bytes. This harness does not cover Wintertal layout integration.

The stock tests parse the shipped GLBs in Node, replacing only PNG decoding. Browser inspection covers decoded textures and reflections. The pantographs, wipers and figures are fixed. Couplers use the rail engine's nominal spacing without moving drawgear.

## Working instrument panel

![The active electric cab at night](gallery/cab-night.jpg)

The six domed indicator lenses are separate Blender parts. R, 0 and V respond to the reverser and power. BAT shows supply, LAMP follows the light switch and P shows a held brake. A small warm source in the cab picks out the brass rims and switches. A Playwright WebKit 27.2 capture on an M2 at 1366 × 850 shows the development renderer at full night with the lamps on. The earlier review sheets above show the original instrument panel.
