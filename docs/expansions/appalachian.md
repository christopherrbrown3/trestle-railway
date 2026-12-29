# Laurel Gap, the Appalachian expansion

This is the working contract for [#65](https://github.com/christopherrbrown3/trestle-railway/issues/65). It is built, and L2 opens it in 2.0.0. Astra 6.3 (in Codex) builds every Blender asset in `tools/stock` and its sibling `tools/scenery`. Claude workers write the TypeScript. Every number here comes from the code on `main` at `a65613f` (1.1.2): 16.38 MiB build, 265 KiB of gzipped JavaScript, 215 Node tests. Change this file only with the producer's approval, in its own pull request.

## Decisions

| # | Question | Decision | Decided by | Effect on the plan |
| --- | --- | --- | --- | --- |
| D1 | Gauge, and which trains run where | **Any train runs on any layout at full prototype size, and overhang on tight curves is accepted.** Each layout keeps its own track gauge: Laurel Gap is standard, and the Swiss layouts stay metre. Every vehicle's running gear follows the rails of the layout it is on (section 2.5). | owner | Nothing refuses a train for its gauge or overhang. At most a soft note appears. T3, T3b and T7 carry the work. No existing GLB is rebuilt |
| D2 | Road name and mark | **Ridge & Hollow Railroad, RHRR** (section 6). Railinc's register needs an account and was not checked | owner | Lettering, heralds and numbers in B2–B5 |
| D3 | Physical phone | **The owner tests Laurel Gap on the owner's own phone before release.** The producer asks for it when Q1 starts, with the checklist in 5.4. Automated runs keep WebKit emulation | owner | Q1 |
| D4 | Budget for later expansions | Open. The 45 MiB expansion target leaves 1 MiB under the 46 MiB cap, with locally served mesh compression already in the plan (2.7.5). Old West and City will still need per-world loading | — | Nothing now |
| D5 | Bell control | **A Bell button beside the horn, key N (B stays the brake), shown only when the driven locomotive has a bell.** The horn button reads Whistle for steam | producer | T9 |
| D6 | Names and release | **Keep the name Laurel Gap. It ships as 2.0.0**, because each expansion bumps the major version. The producer runs Publish Trestle after the playtest | owner | L2, R1 |
| D7 | Build cap | **Raise the build cap from 28 MiB to 46 MiB.** The expansion stays at or below 45 MiB and 415 KiB of gzipped JavaScript, under the unchanged 480 KiB script cap. The close views of rock, plants and river took the script target from 390 to 410 KiB on 23 December 2026. K1b adds 4.66 MiB of Blender assets and about 8 KiB of script for planting, detail levels and lighting. With that measured cost the targets move from 44 to 45 MiB and from 410 to 415 KiB (2.7.5) | producer | 2.7, 5.2 |
| D9 | Content-Security-Policy | **The page's Content-Security-Policy gains only `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'`, so the meshopt decoder and the BasisU transcoder run from the site's own origin. Nothing loads from anywhere else** | producer | T13 |

### Why the running gear follows the rails (D1)

Two designs meet D1. The table counts what each one costs.

| | One metre gauge everywhere | Gauge per layout, running gear follows the rails (chosen) |
| --- | --- | --- |
| Track | metre on every layout. T3 shrinks to an American tie and ballast look, and T3b is dropped | Laurel Gap standard, Swiss layouts metre. T3 and T3b stay |
| New stock | Astra builds the trucks, drivers, rods and cylinders 0.22 m narrower on each side | built to standard gauge as the prototypes are, plus one material rule (2.5) |
| Existing five GLBs | unchanged | unchanged. Today `Chassis` appears only in `chassis.py`'s bogies and wheelsets, so the runtime can move it |
| Runtime | nothing new | T7 adds a lateral warp to the `Chassis` material and its shadow, plus a lateral offset on the animated rods. About one extra day of work, no extra draw calls and no new nodes |
| How Laurel Gap looks | a 3.4 m body over 1 m track, the proportions of Cape gauge rather than an N&W J | prototype proportions on its own layout. Swiss bogies on Laurel Gap spread 0.22 m each side, still under their bodies. American running gear on Swiss layouts pulls in by the same amount |

The wheels could also be moved with new rig nodes. That would mean splitting every truck and wheelset into left and right parts, rebuilding all five existing GLBs and adding about 10–16 draw calls to each car. The warp gives the same result without any of that. The second design costs one more piece of runtime work and keeps the American trains looking like their prototypes on their own layout, which matters most for an expansion that celebrates the region's locomotives. The cost difference is small, so this is a design choice and needs no further owner decision.

## 1. Pull requests

Each pull request is small, focused and linked to #65 as "Part of #65", and only R1 closes it. Branches are `christopherrbrown3/lg-<id>-<slug>`. Merge `main` into a branch to update it. Each one ends with the producer handoff: branch, exact SHA, tests, evidence and gaps. The producer merges each pull request once its checks pass. The owner never merges or publishes by hand.

**Hidden until ready.** T1 registers every new id at once, with a `ready: false` flag on its registry row. Production builds hide anything that is not ready. Dev builds, `vite --mode e2e` builds and Node tests show everything. That rule lives in one constant, `preview` in `src/preview.ts`. L2 flips every flag in one commit, so `main` never shows half an expansion.

| PR | Worker | Scope | Owns (new files in italics) | Depends on |
| --- | --- | --- | --- | --- |
| **A0** | Claude | This plan | `docs/expansions/appalachian.md`, index links | — |
| **A3** | Qwen4 (local) or Claude | Review-shots capture script: builds the `lichtensee`, `twin` and `bench` worlds, later `laurelgap`, and renders the fixed cameras of the [Laurel Gap look](laurelgap-look.md#4-fixed-review-cameras) into ignored `output/review/` | *`scripts/review-shots.mjs`*, its notes in [look](laurelgap-look.md#capture-script-and-where-shots-live) section 4 | T1 |
| **T1** | Claude | Format 2 and the expansion vocabulary. All new ids, gauge and style fields, validation, frozen format 1 vocabulary, stub rows in every registry, `preview` flag | `src/world/types.ts`, `src/rail/types.ts`, `src/library/layout.ts`, *`src/preview.ts`*, *`src/world/laurelgap.ts`* (flat stub) and its dispatch line in `src/world/elevation.ts`, the land label in `src/ui/collection-model.ts`, *`src/village/appalachian/*.ts`* (box stand-ins), new rows in `src/editor/scenery.ts`, `src/ui/editor.ts` (`MARKS`, palette filter), `src/ui/consist-model.ts` (`ROSTER`, roster filter), `src/village/index.ts`, *`test/fixtures/format1/`*, `test/layout*.test.ts`, `test/library-*.test.ts`, `docs/library.md` | A0 |
| **T2** | Claude | Rig contract test and stand-in stock, including the rule that `Chassis` appears only on running gear | *`test/fixtures/rig.ts`*, *`test/rig.test.ts`*, *`scripts/stock-stats.mjs`*, `test/vehicles.test.ts`, `test/assets.test.ts` (per-rig node checks) | T1 |
| **T3** | Claude | Track gauge per layout: rails, ties, ballast, cut widths, tunnel and arch widths and scenery clearance from the layout's gauge, no catenary on standard gauge. Timber ties in varied tones with a small jitter in spacing and angle, tie plates and spike heads, the ballast shoulder profile, and ties sitting down in the ballast. Soft rail-tools notes for curves, spacing and board edge by gauge, and for two bridge tracks closer than 8 m | `src/view/track.ts`, `src/world/field.ts`, `viaduct()` and `bore()` in `src/view/engineering.ts`, `siteProblem` in `src/editor/scenery.ts`, warnings in `src/build/rail-curves.ts` and `src/build/rail-tools.ts`, `buildRail` call in `src/view/railway.ts`, `docs/architecture.md` scale contract | T1 |
| **T3b** | Claude | Choose the gauge for a blank board, hidden until L2 | `src/ui/collection.ts`, `src/ui/collection-model.ts`, `src/world/lichtensee.ts` (`emptyLayout(gauge)`) | T3 |
| **T4** | Claude | Themed scenery tray and the bridge-style picker in Track and Select | `src/ui/editor.ts` (tray and structure controls), `src/ui/editor.css`, `e2e/editor.spec.ts` | T1 |
| **T5** | Claude | Steel trestle and girder bridges, with the per-style dispatch | *`src/view/bridges/steel.ts`*, `structures()` in `src/view/engineering.ts`, `BRIDGE_COST.steel` row | T1, merges after T3 |
| **T6** | Claude | Timber trestle | *`src/view/bridges/timber.ts`*, `BRIDGE_COST.timber` row | T5 |
| **T7** | Claude | Steam running gear: frame pivots, offset, pilot and trailing trucks, drivers, rods and valve gear, axles A–C, optional lamps. Running gear that follows the layout's gauge on every vehicle, the five existing ones included (2.5) | `src/stock/index.ts`, *`src/stock/steam.ts`*, `src/rail/route.ts` (`offset`, `trucks`), pose loop in `src/view/railway.ts`, `docs/rail.md`, `docs/stock.md` (rig section) | T2, B1 for browser review |
| **T8** | Claude | Smoke, steam, firebox and cabs: emitters from markers, firebox glow, steam backhead, mph dials | `src/view/weather.ts`, *`src/stock/cab.ts`*, `weather.engine` call in `src/view/railway.ts` | T7 |
| **T9** | Claude | Synthesised steam and American diesel sound, bell and whistle | `src/sound.ts`, `src/ui/desk.ts`, `src/ui/workbench.ts` (key N), `Listening` block in `src/view/railway.ts`, `scripts/check-sound.mjs`, `test/sound.test.ts`, `docs/sound-checks.md` | T7 |
| **T10** | Claude | Consists for the new stock: tender pairing, every vehicle offered on every layout, a soft overhang note, side profiles, two liveries, and the test that every train places and runs on every bundled layout | `src/ui/consist-model.ts` (all but `ROSTER` rows), `src/ui/consist.ts`, `src/editor/trains.ts`, `test/consist.test.ts`, *`test/every-train.test.ts`* | T1 |
| **T11** | Claude | Appalachian look: soil, rock strata, river (olive-brown pools, riffles and foam around rocks and piers, a wet band at the waterline), golden hour, ridge backdrop | `src/view/landscape.ts`, `src/view/sky.ts`, `src/view/operating.ts` | T1 |
| **T12** | Claude | Packing (2.7.5): the raw GLB export from `tools/stock/build.py`, and `tools/stock/pack.mjs`, which writes the two packed files for each vehicle with meshopt compression and KTX2 maps, from pinned devDependencies and no network call at build time | *`tools/stock/pack.mjs`*, the raw-export step in `tools/stock/build.py` | B1. Merges after B1 and before B2, so B2–B5 commit packed files |
| **T13** | Claude | The runtime level picker and the decoders (2.7.2, 2.7.5): a level per car once a frame after the poses, the bundled meshopt decoder, the BasisU transcoder copied into `public/basis/`, and the Content-Security-Policy change (D9). A test checks that the copies match `node_modules` | the level picker in *`src/stock/levels.ts`*, *`public/basis/`*, the CSP in `index.html`, and its test | T7, T12 |
| **K1** | Claude | Autumn forest kit: oak, maple, poplar, laurel, outcrop, coal pile (all instanced), autumn tints on Appalachian land. New crown, shrub and outcrop generators, not new tints on today's trees, which fail the bar ([look](laurelgap-look.md#5-pipeline-verdict) section 5). Colour varies inside each crown, foliage has a back-light term and shrubs touch the ground. Expect a larger PR than a retint | `src/view/forest.ts`, own `SCENERY` rows | T1 |
| **K1b** | Claude | The woods again. The owner turned down K1's code-built trees on Laurel Gap and asked for modelled ones, so the trees, laurel, ledges and coal are made in Blender and drawn at three levels of detail, with a budget for each quality setting (2.7.7). `forest.ts` keeps the Alpine woods | *`tools/woodland/`*, *`public/woodland/`*, *`src/view/{woodland,foliage,planting,stones}.ts`*, `src/view/forest.ts`, `docs/assets.md` row | L1 |
| **K2** | Claude | Coal town buildings: company house, company store, clapboard church, plus the shared Appalachian village finishes | `src/village/appalachian/{camphouse,store,chapel}.ts`, finishes in `src/village/workshop.ts`, `tools/village/surfaces.mjs`, `public/village/*.webp` (new maps), own footprint and `PIECE_COST` rows, `docs/village.md` | T1 |
| **K3** | Claude | Depot with canopied platform, and the coal tipple that straddles a siding: the straddle rule, a procedural stand-in tipple, and the cached GLB loader that shows B6's tipple once it lands | `src/village/appalachian/{depot,tipple}.ts`, `restingLift` and the straddle rule in `src/editor/scenery.ts`, own rows | T3, K2 |
| **K4** | Claude | Trackside details: water tank, signal, crossing sign, mail cart. The signal is a new American searchlight or semaphore model and does not reuse today's colour-light signal | `src/village/appalachian/{tank,signal,crossbuck,mailcart}.ts`, own rows | T1, K2 finishes |
| **K5** | Claude | Scenery plates for all 32 kinds | `scripts/scenery-plates.mjs`, `public/scenery.png` (only owner), `docs/scenery-plates.md`, ledger row | K1–K4 |
| **B1** | Astra | Blockout rigs for all six models through the real pipeline, built to standard gauge, with every node, marker and material named and `Chassis` only on running gear, under 3,000 triangles each | *`tools/stock/{northern,northerntender,daycoach,observation,widecab,hopper}.py`*, *`tools/stock/truck.py`*, *`tools/stock/herald.py`*, `tools/stock/build.py` (registers all six, only edit), `FINISH` in `tools/stock/geometry.py`, `public/stock/<id>.glb` | T1. Merges after T2 |
| **B2** | Astra | Northern and tender, finished | `northern.py`, `northerntender.py`, their GLBs, `docs/stock.md` rows | B1 |
| **B3** | Astra | Wide-cab diesel, finished | `widecab.py`, GLB, row | B1 |
| **B4** | Astra | Day coach and observation car, finished | `daycoach.py`, `observation.py`, GLBs, rows | B1 |
| **B5** | Astra | Coal hopper, loaded and empty | `hopper.py`, GLB, row | B1 |
| **B6** | Astra | Coal tipple, finished, in Blender through `tools/scenery`, a sibling of `tools/stock` that reuses its `geometry.py`, `finish.py` and export path. At most 14,000 triangles at full detail, 8 draw calls and one embedded 512² map, with the same three detail levels and file split as the stock (A1, section 2). Origin at rail top on the siding's centre line, legs outside the 2.6 m clear half-width, a `Glow` material for its lamps, no external URIs. Its GLB, about 0.7 MiB, counts inside A1's expansion total. Beyond 2.8's limits, B6 also edits `tools/scenery` and the tipple GLB | *`tools/scenery/`* (`build.py`, `tipple.py`), *`public/village/tipple.glb`*, `docs/assets.md` row | K3 (footprint and straddle rule). After B5 in the Blender lane |
| **L1** | Claude | Laurel Gap: terrain, track, trains, planting and the town. Adds Laurel Gap to the every-train test | `src/world/laurelgap.ts`, *`test/laurelgap.test.ts`*, `test/every-train.test.ts`, *`docs/laurelgap.md`*, `docs/references.md` rows, the Laurel Gap camera rows in `scripts/review-shots.mjs` | T1, T3, A3. Merges after T5, T6 |
| **L2** | Claude | Open Laurel Gap: gallery entry, cover, flip every `ready` flag, player guide | `src/ui/collection.ts` entry, *`public/routes/laurelgap.jpg`*, `scripts/route-covers.mjs`, `test/collection.test.ts`, `e2e/scene.spec.ts`, `e2e/pictures.spec.ts`, `docs/guide.md`, `docs/assets.md` row | every T, K and B PR, and L1 |
| **Q1** | Claude, test runner, owner | Budgets, soak and Safari check on the finished scene, and the owner's phone check (5.4) | `scripts/stress.mjs`, `scripts/check-safari.mjs` (Laurel Gap steps), `docs/stress-test.md` section (text only) | L2 |
| **Q2** | Muse, Claude | Muse, the playtest agent, runs the playtest round, and the owner may join. Claude workers then fix what it finds, one focused PR per fix | as each fix needs | Q1 |
| **R1** | Claude | Release 2.0.0: version, README, release checks. Closes #65 | `package.json`, `package-lock.json`, `README.md`, `docs/release-checks.md` | Q2 |

### Lanes and waves

Lanes run side by side. A lane merges in the order shown, and each pull request merges `main` before its final review.

- **Format and UI:** T1 → T4 → T10 → T3b
- **Track and bridges:** T3 → T5 → T6
- **Stock runtime:** T2 → T7 → T8 → T9 → T12 → T13
- **Look and kit:** A3 (merges first and blocks nothing; until it lands, workers capture by hand at the look's positions), T11, K1, K2 → K3, K4 → K5
- **Blender (Astra, one Blender process at a time, reserved with the producer):** B1 → B2 → B3 → B4 → B5 → B6
- **Layout:** L1 → L2 → Q1 → Q2 → R1

| Wave | Opens when | Pull requests |
| --- | --- | --- |
| 1 | A0 merged | T1. Astra starts B1 locally from this contract |
| 2 | T1 merged | A3 first, then T2, T3, T4, T10, T11, K1, K2, K4 |
| 3 | T2, T3 merged | B1 merge, T12, T5, K3, T3b, T7, L1 begins |
| 4 | B1, T5, T7 merged | T6, T8, T9, B2 → B5 → B6. K3's stand-in tipple keeps L1 unblocked until B6 lands |
| 5 | Kits, stock and bridges merged | K5, T13, L1 merge, then L2 |
| 6 | L2 merged | Q1, Q2, R1 |

### Shared files

Where two pull requests must touch one file, each edits only its own rows or region. T1 writes every new registry row as a multi-line object with one property per line. Biome keeps an object expanded once it is written that way, so edits to different rows never touch adjacent lines and git merges them mechanically. Never reformat or reorder a registry.

| File | Who adds what | Order |
| --- | --- | --- |
| `src/world/types.ts`, `src/rail/types.ts` | T1 adds every type, id and row. Later PRs change numbers only in their own `STOCK` row, and only after the producer agrees | T1 first |
| `src/library/layout.ts` | T1 owns the code. T5 and T6 edit their `BRIDGE_COST` row. K1–K4 edit their `PIECE_COST` rows | T1 first |
| `src/editor/scenery.ts` | T1 adds rows. T3 changes the clearance expression in `siteProblem`. K3 adds the straddle branch and `restingLift` for the depot. K1–K4 correct only their own rows' measures, and L2 flips `ready` | T1, T3, K3, L2 |
| `src/ui/editor.ts` | T1 adds `MARKS` rows and the `preview` palette filter. T4 owns everything else | T1, then T4 |
| `src/ui/consist-model.ts` | T1 adds `ROSTER` rows and the roster filter. T10 owns the rest. L2 flips `ready` | T1, T10, L2 |
| `src/ui/collection-model.ts`, `src/ui/collection.ts` | T1 adds the Appalachian land label. T3b adds the gauge choice for a blank board. L2 adds the gallery entry | T1, T3b, L2 |
| `src/village/index.ts` | T1 points every new kind at its stand-in module and adds footprint rows. K2–K4 edit only their footprint rows. The models themselves live in their own files | T1 first |
| `test/every-train.test.ts` | T10 creates it for Lichtensee, Wintertal and both blank boards. L1 adds Laurel Gap | T10, L1 |
| `src/view/railway.ts` | T3 changes the `buildRail` call (gauge, no catenary). T7 changes the pose loop and passes the layout's gauge to each car. T8 changes the exhaust call. T9 changes the `Listening` object | T3, T7, T8, T9 |
| `src/view/engineering.ts` | T3 changes widths inside `viaduct()` and `bore()`. T5 changes the dispatch in `structures()` | either order |
| `tools/stock/build.py` | B1 registers all six models and their default paint. T12 adds the raw export step (2.7.5). B2–B5 never edit it | B1, then T12 |
| `public/scenery.png` | K5 only. It is a binary and cannot merge | K5 |
| `scripts/review-shots.mjs` | A3 creates it. L1 adds the Laurel Gap camera rows | A3, L1 |
| `docs/assets.md` | Each PR that ships a file adds its own row. Keep both rows when merging | any |
| `docs/guide.md` | L2 writes the player text for everything that L2 turns on. R1 does the final pass | L2, R1 |
| `docs/stock.md` | Each B PR edits its own table row. T7 adds the steam rig section | B order |

### Rules for every pull request

- Ids are lower case ASCII letters only (`[a-z]+`). `src/ui/editor.ts` reads actions as `ed-<verb>-<arg>` and splits on hyphens, so `company-house` would break the tray.
- New review captures, videos and stress reports stay private under ignored `output/`. Only shipped assets and the gallery cover are committed. Record the browser, version and hardware, and keep WebKit or emulation results apart from Safari and physical devices.
- No network calls at runtime. No downloaded art beyond the CC0 materials already listed in [assets](../assets.md), unless the producer approves and the ledger records it.
- A visible change needs a visual review verdict under section 6 of the [Laurel Gap look](laurelgap-look.md#6-review-protocol) before merge. The verdict and its findings go into the handoff as text, without images.

## 2. Rolling-stock contract

This section is for Astra and the T2 and T7–T10 workers at once. Today's pipeline stays the same. A Blender program in `tools/stock` builds each vehicle in background mode. `build.py` exports one GLB per vehicle id to `public/stock/<id>.glb`, and `loadVehicle(kind)` in `src/stock/index.ts` loads it once and shares the geometry between cars.

### 2.1 Vehicles

All seven ids are new. They are built for standard gauge, 1.435 m, at full prototype size, and they run on any layout (2.5). Lengths are over couplers, or to the drawbar pin between the engine and the tender. The pivot spacing is the `wheelbase` field in `STOCK`, the distance between the two body pivots. Prototype figures come from Wikipedia's [N&W class J](https://en.wikipedia.org/wiki/Norfolk_and_Western_Class_J_(1941)) (109 ft 2 in engine and tender, 11 ft 2 in wide, 16 ft high, 70 in drivers, 36 in leading and 42 in trailing wheels) and [GE Dash 9-40CW](https://en.wikipedia.org/wiki/GE_Dash_9-40CW) (73 ft 2 in, 57 ft 3 in truck centres, 10 ft 3.5 in wide, 15 ft 4.5 in high) pages. The car figures follow ordinary US practice for 85 ft streamlined coaches and three-bay open hoppers.

| Id | Role | GLB | Length (m) | Pivot spacing (m) | Offset (m) | Extra trucks (m) | Width × height (m) | Top speed (m/s) | Voice | After |
| --- | --- | --- | ---: | ---: | ---: | --- | --- | ---: | --- | --- |
| `northern` | locomotive, tender `northerntender` | northern.glb | 19.20 | 5.91 | −0.26 | pilot +6.36, trailing −5.95 | ≤ 3.40 × 4.88 | 22 | steam | streamlined 4-8-4, N&W J |
| `northerntender` | tender | northerntender.glb | 14.07 | 8.30 | 0 | — | ≤ 3.30 × 4.60 | 22 | — | its tender |
| `daycoach` | car | daycoach.glb | 25.90 | 18.10 | 0 | — | ≤ 3.05 × 4.10 | 22 | — | lightweight coach |
| `observation` | car | observation.glb | 25.90 | 18.10 | 0 | — | ≤ 3.05 × 4.10 | 22 | — | round-end observation |
| `widecab` | locomotive | widecab.glb | 22.30 | 17.45 | 0 | — | ≤ 3.14 × 4.69 | 18 | chime | six-axle wide cab, Dash 9-40CW |
| `hopper` | car, loaded | hopper.glb | 15.50 | 11.00 | 0 | — | ≤ 3.20 × 4.15 | 16 | — | three-bay open hopper |
| `emptyhopper` | car, empty | hopper.glb (`model: 'hopper'`, `load: false`) | 15.50 | 11.00 | 0 | — | ≤ 3.20 × 3.85 | 18 | — | the same car |

`STOCK` gains these fields, all set by T1. `gauge: 'metre' | 'standard'`, the gauge the model is built for. `curve?: number`, the tightest radius in metres at which it stays within its layout's clearance: 45 for the passenger set, 40 for `widecab` and 30 for the hoppers. It drives soft notes only. `role: 'locomotive' | 'tender' | 'car'`, which replaces the hard-coded `LOCOMOTIVES` lists. `tender?: Vehicle`. `offset?: number`, the distance the pivot midpoint (the model origin) sits ahead of the length centre. `trucks?: number[]`, the x positions of extra guided trucks relative to the origin. `model?: string`. `load?: boolean`. `voice?: 'electric' | 'diesel' | 'steam' | 'chime'`. The five existing rows gain `gauge: 'metre'`, their roles and their voices, and nothing else changes for them.

Wheel radii are 0.889 m for the drivers, 0.457 m for the pilot, tender, coach and hopper wheels, 0.533 m for the trailing truck and 0.508 m for the diesel. Truck axle spacing is 1.80 m on the pilot truck, 1.60 m on the trailing and tender trucks, 2.74 m on the coaches, 2.07 m on the diesel's three-axle trucks and 1.78 m on the hopper. The tender rides on two three-axle trucks. Build exactly to these numbers. If one must change, the producer changes `STOCK` in a TypeScript PR first and the GLB follows.

### 2.2 Files and export

- One program per vehicle, `tools/stock/<id>.py` with `build()`, plus the shared modules `truck.py` (American trucks and wheelsets on standard gauge) and `herald.py` (lettering and heralds). Reuse `geometry.py`, `finish.py`, `chassis.py` and `lettering.py`.
- Run `Blender --background --factory-startup --python-exit-code 1 --python tools/stock/build.py -- northern northerntender` and so on. `--fast` is for previews only, and a committed GLB comes from a full build. Two full builds must give identical bytes (SHA-256), as the current set does.
- Output is glTF 2.0 binary with Y up, every map embedded as PNG, no external URIs, no animations, cameras or lights, and `COLOR_0` on every primitive. The editable scenes go to ignored `output/stock/<id>.blend`. This raw export is packed into the two committed files of 2.7 by `tools/stock/pack.mjs` (T12), with meshopt compression and KTX2 maps (2.7.5).
- Lettering and heralds are original geometry or one embedded map. No N&W or Norfolk Southern names, heralds, lettering styles or numbers. Section 6 has the road name and numbers.

### 2.3 Units, axes, origin and fit

- Prototype metres, with the conceptual 1∶87 table scale as today. Author with +X toward the nose, +Y up and +Z to the right. `blender()` in `build.py` converts at the boundary, so do not rotate by hand.
- The origin is at the top of the rail, midway between the two body pivots, which is the [shared contract](../architecture.md#shared-contract). With an offset, the mesh bounds run from `−length/2 − offset` to `length/2 − offset` along x, to within 2 mm. For `northern` that is −9.34 to +9.86.
- As built, the tread contact is at y = 0 at |z| = 0.7175 (half of 1.435), within 0.069 m. The flange bottom sits 0.01–0.04 m below the rail top, inside |z| = 0.61–0.65. T2 generalises the wheel test in `test/vehicles.test.ts` by gauge.
- |z| ≤ 1.72 everywhere and y ≤ 4.95. Nothing hangs below y = 0.06 apart from the wheel flanges.
- Couplers are knuckle couplers, centred at y = 0.876 with the face at the ends of the length. Markers `FrontCoupler` and `RearCoupler` mark the knuckle centres. A mixed train couples at the rail engine's nominal point, and the different coupler heights and styles of Swiss and American cars are accepted.

### 2.4 Nodes

The generator's `part()` makes an empty pivot node `<Part>`, with one mesh child `<Part>_<Finish>` for each finish. The runtime drives the pivot node and never the mesh, so a part may carry several finishes. `marker()` makes an empty with no mesh. `build.py` parents every marker to `Body` today, so B1 extends it to take a parent part for the crank, eccentric and `<Part>End` markers. Right-hand parts end in `R` (+Z) and left-hand parts in `L` (−Z). At the rest pose the travel is 0 and every lever is closed or off.

**Bogie rig**, for `northerntender`, `daycoach`, `observation`, `widecab` and `hopper`. It is today's rig with up to three axles a truck.

| Node | Parent | Origin | Runtime |
| --- | --- | --- | --- |
| `Body` | root | the model origin | posed between the two pivots |
| `FrontBogie`, `RearBogie` | root | truck pivot at rail top, x = ±wheelbase/2 | position and tangent from the track |
| `FrontAxleA`, `FrontAxleB`, `FrontAxleC`, and the same for `Rear` | its truck | axle centre, so its y is the wheel radius | `rotation.z = −travel / y`. Letters run front to back in each truck |

**Steam rig**, for `northern`. The drivers are held in the frame, so the body pivots are the first and last driving axles, and the pilot and trailing trucks follow their own points on the track.

| Node | Parent | Origin and rest pose | Runtime |
| --- | --- | --- | --- |
| `Body` | root | midway between the first and last driving axles, at rail top | posed between the pivots |
| `FrontBogie`, `RearBogie` | root | empty, at the first and last driving axle, y = 0 | pivots only, no meshes |
| `Driver1` … `Driver4` | `Body` | axle centre, front to back, 1.97 m apart, y = 0.889 | roll by travel |
| `PilotTruck`, `TrailingTruck` | root | truck pivot at rail top, x = +6.36 and −5.95 | position and tangent from the extra samples |
| `PilotAxleA`, `PilotAxleB`, `TrailingAxleA`, `TrailingAxleB` | its truck | axle centre | roll by travel |
| `CrankR`, `CrankL` (markers) | the main driver | main crank pin. Rest: right pin directly ahead of the axle (+X), left pin directly above it (+Y), so the right side leads by a quarter turn | turn with the wheel. Their parent marks the main driver |
| `EccentricR`, `EccentricL` (markers) | the main driver | return-crank pin | turn with the wheel |
| `SideRodR`, `SideRodL` | `Body` | at the main crank pin | translate with the crank pin, never rotate |
| `MainRodR`, `MainRodL` | `Body` | big end at the crank pin. Its child `MainRodREnd` is at the crosshead wrist pin | follow the pin and turn to keep the end on the crosshead |
| `CrossheadR`, `CrossheadL` | `Body` | wrist pin. Carries the piston rod and union link | slide along x on the guides |
| `EccentricRodR`, `ExpansionLinkR`, `RadiusRodR`, `CombinationLeverR` and the same with `L` | `Body` | origin at the part's driving joint, a child `<Part>End` at its driven joint, `ExpansionLinkRDie` at the connecting link's middle pin and `CombinationLeverRPin` at the valve stem. Valve gear in mid gear | T7 solves the links each frame to within 1.5 cm at every pin |
| `SwingLinkR`, `BellCrankR`, `UnionLinkR`, `ValveStemR` and the same with `L` | `Body` | the rest of the Baker gear: yoke hanger pin, bell crank shaft, wrist pin and valve stem pin. `<Part>End` at the driven joint and `BellCrankRIn` at the joint with the connecting link | solved with the links above. The valve stem slides level |
| `ReverseYoke`, `ReachRod` | `Body` | the yokes' shaft and the reach rods' front pin, both sides in one part at z = 0. `ReverseYokeHanger` at the swing links' pin, and an `End` on each | turn with the reverser |

**Markers and cab parts.** Markers are children of `Body` unless the steam rig says otherwise. Model each gauge needle pointing along local +Y. The runtime sets `rotation.z = π (0.75 − 1.5 f)`, so zero sits at half past seven and full scale at half past four, as on No. 614.

| Name | On | What |
| --- | --- | --- |
| `Eye` | every vehicle | camera eye. On `northern` and `widecab`, at a seated engineer's eyes on the right (+Z) side |
| `EyeTarget` | `northern`, `widecab` | the look point, about 30 m ahead, so the camera needs no hard-coded target |
| `FrontLampT`, `FrontLampL`, `FrontLampR` | `northern` front, `widecab` front | headlight and classification or ditch lights. T is required, and L and R are optional |
| `RearLampT`, `RearLampL`, `RearLampR` | `northerntender`, `widecab`, `observation` | backup light or marker lamps. The lamp sprite sits on the marker |
| `Stack` | `northern` | stack mouth centre |
| `CockR`, `CockL`, `Whistle` | `northern` | cylinder cock outlets and whistle mouth |
| `FireboxGlow` | `northern` | ashpan glow under the cab |
| `Exhaust` | `widecab` | exhaust stack mouth. No. 241 keeps its current fixed outlet |
| `FrontCoupler`, `RearCoupler` | every new vehicle | knuckle centres |
| `Speedometer` | `northern`, `widecab` | miles per hour, 0–100 |
| `BoilerGauge` | `northern` | 0–400 psi, with a red mark at 300 |
| `BrakeGauge`, `AirGauge` | `northern`, `widecab` | brake cylinder 0–160 psi and main reservoir 0–160 psi |
| `WaterGlass` | `northern` | origin at the bottom of the glass. The runtime scales local y from 0 to 1 |
| `Throttle`, `Reverser`, `BrakeValve` | `northern`, and `Throttle` on `widecab` | levers turning about local z, from rest to −1.0 rad (throttle open), ±0.6 rad (forward or back) and −1.2 rad (full service) |
| `Load` | `hopper`, `northerntender` | coal load part. Hidden on `emptyhopper` |
| `PassengersA`, `PassengersB` | `daycoach`, `observation` | the two seating groups, as on the Swiss coach |

### 2.5 Materials

Material names are finish names, and `tools/stock/geometry.py` `FINISH` holds the factors. Fixed colours ride in the baked vertex colours, as today. Use at most 12 materials for `northern` and 11 for the others.

| Finish | Use | Runtime |
| --- | --- | --- |
| `Enamel` | the livery colour of the train: the stripe on the engine and tender, the coach bodies, and the diesel and hopper bodies | cloned for each car and set by `setColor` |
| `Satin`, `Alloy`, `Chassis` | fixed paint (black boiler, gold lettering, herald), bright metal and rods, running gear | shared |
| `Glass`, `DialGlass` | windows and gauge crystals | depth write off, as today |
| `Instruments`, `Interior`, `CeilingLights`, `FrontLights`, `RearLights` | as on today's stock | cloned and lit by the runtime |
| `Firebox` (new) | firebox and fire door glow | cloned. T8 drives `emissiveIntensity` from throttle and night with a 6–9 Hz flicker |
| `Coal` (new) | tender coal and the hopper load | shared, rough near-black with faint specular glints |

#### Running gear on any gauge

Every train runs on every layout, so a vehicle's running gear moves to the rails of the layout it is on. The model is never rebuilt for this, and the bodies keep their full size.

- **Material rule.** `Chassis` goes on every mesh that must follow the rails, and nothing else. That means wheels, axles, truck frames, bolsters, axleboxes, springs and brake gear, and on `northern` also the cylinders, slide-bar guides, valve-gear brackets and the inner frames. The body shell, skirts, steps and pilots never use `Chassis`. The animated rods, crossheads and valve gear use `Alloy`. Every mesh with `Chassis` belongs to a part whose origin lies on the centre line (z = 0): a truck, an axle, a driver, `Body`, `ReverseYoke` or `ReachRod`. Today's five models already follow this, because `chassis.py` is the only place that uses `Chassis`.
- **Warp.** For a vehicle built for gauge g on a layout of gauge G, the runtime sets k = G/g and Δ = (G − g)/2. In the vertex shader of the car's `Chassis` material, a vertex at local z moves to z·k when |z| ≤ g/2 and to z + sign(z)·Δ beyond that. The treads land on the rails, axles and bolsters stretch or shrink, and side frames, axleboxes and cylinders move rigidly. Only the inner halves of the wheels change thickness, hidden behind the rails.
- **Animated gear.** T7 adds ±Δ to the z of the side rods, main rods, crossheads, valve gear and their markers, which it positions every frame anyway.
- **Per car.** Each car clones its `Chassis` material, as it already does `Enamel`, and gives its shadow depth material the same warp, so the old and new layouts can overlap during a switch. There is one shader program, no new node and no extra draw call.
- **Tests** read the built geometry, so the wheel tests in `test/vehicles.test.ts` still check each model at its own gauge. T7 adds the warp tests in 5.1.

### 2.6 Engine and tender as one unit

- They are two vehicle ids, so the rail model stays one rigid body for each vehicle. `STOCK.northern.tender` names `northerntender`.
- In the data, every `northern` is followed directly by `northerntender`, and a tender only ever follows its engine. A tender never leads. T1 refuses anything else with a sentence naming the vehicle.
- In the consist editor (T10), adding a Northern adds both. Removing or moving either one removes or moves both. The lead list never offers the tender. The roster shows one tile, "Northern No. 917 with tender".
- The two vehicles abut at the drawbar pin. The cab's back sheet stays at least 0.30 m inside the engine's length and the tender's front bulkhead at least 0.30 m inside its own. That 0.60 m gap stays open down to the 45 m curves in section 3.1. The fall plate belongs to the engine, at most 1.2 m wide.
- The engine carries the headlight, smoke, sound, firebox and cab view. The tender carries the backup light and its coal. Running tender first means driving in reverse, so the tender's backup light turns white.
- One train colour paints both stripes and the coaches. Several engines in one train (double heading) are allowed. Only the lead engine voices, as today.

### 2.7 Detail levels and budgets

Each new vehicle is built at three levels of detail. **Full** is for close-ups, the cab and photographs on laptops and desktops. **Middle** is for the middle distance and is the highest level on phones and at Economy quality. **Far** is for distant trains. The numbers below come from a stress scene measured on the M2 (2.7.6). The full levels are set by what an M2 in Safari or WebKit can hold, as the product brief asks, and phones and Economy drop to the lighter levels. Today's powered stock is 30,000–40,000 triangles and 26 draw calls at a single level, and today's five GLBs stay exactly as they are.

#### 2.7.1 Files and the rig on every level

- **Two files for each vehicle.** The base file `public/stock/<id>.glb` holds the whole rig and the middle and far levels. Every device loads it. The detail file `public/stock/<id>-detail.glb` holds the full level. Only a setting that allows full detail loads it (2.7.2), after the first picture of a layout that shows the vehicle, one file at a time. The middle level stands in until the detail file arrives. If it fails to load, the middle level stays and the console gets a warning, with no error sheet.
- **One rig.** Every pivot node (`Body`, the trucks, axles, drivers, rods, valve gear, levers and `Cab`) and every marker exists once, in the base file. Each level hangs its own meshes under the same pivots: full `<Part>_<Finish>`, middle `<Part>_<Finish>_Mid` and far `<Part>_<Finish>_Far`. The detail file repeats the pivot tree as empties with the same names and transforms, to within 0.1 mm, so that T13 can graft each full mesh onto the matching pivot of every car. The runtime drives pivots only, so every level moves together, and T7's lateral offset on the rods (2.5) moves every level.
- **Materials are shared.** All three levels use the same finishes, except that the Northern's middle level leaves off the `Interior` finish and hangs its cab lining on the dials' `Instruments` draw. The packer allows that for the Northern alone. No more than 12 materials for `northern`, 11 for the other vehicles and 8 for `hopper`. Each car keeps one material for each finish, shared by its levels. Its cloned `Enamel`, lamps and the warped `Chassis` (2.5) therefore work on every level with no extra shader program. Every level follows the `Chassis` rule in 2.5.
- **What each level must keep.** Drivers, side and main rods, crossheads and truck frames have meshes at every level, because their motion reads from a distance. Valve-gear links, cab levers and gauge needles may have no far mesh. The engine's truck wheelsets may ride on their truck's mesh below full, where plain turned wheels show no roll. Parts under `Cab` need full and middle meshes, because phones see the middle level in the cab. The same goes for the gauge faces: ticks, figures and MPH or PSI on every dial, with the figures at least 0.19 of the dial's radius tall in bold strokes. A phone 390 px wide can then read them even at Auto's lowest resolution, which drops thin strokes between its pixels.
- **Silhouette.** The middle level stays within 2 cm of the full level's silhouette, and the far level within 10 cm. At the switch sizes in 2.7.2 that is less than one device pixel, so a switch never moves an edge visibly. `stock-stats` checks it by comparing the bounding box of every pivot's meshes at each level with those at full detail.
- **Single-level files.** A base file whose meshes carry no level suffix and that has no detail file is one level used at every distance. That covers today's five GLBs and B1's blockouts, so neither changes.

#### 2.7.2 Picking a level

T13 picks a level for each car once a frame, after the poses.

**Size on screen.** p is the car's length projected at its centre, in device pixels: length × canvas height ÷ (2 tan(fov/2) × distance from the camera). The car draws full detail when p ≥ 520, middle when p ≥ 110 and far below that. In the following camera at Auto on the M2 (2059 × 1067 pixels, 34° and 44 m), the Northern spans about 760 px broadside and draws full detail, while a coach 150 m away spans about 300 px and draws middle.

**Highest level allowed.** The setting and the device cap the level and set the whole-scene limit.

| Setting | Device | Highest level | Stock on screen at once |
| --- | --- | --- | --- |
| Studio, Fine | any | full | 1,200,000 triangles and 500 draw calls |
| Auto | laptop, desktop or tablet | full | 750,000 triangles and 400 draw calls |
| Auto | phone: a coarse pointer and a shorter screen side under 600 CSS px | middle | 150,000 triangles and 160 draw calls |
| Economy | any | middle | 150,000 triangles and 160 draw calls |

Auto also moves to the phone row while its adaptive resolution is at 0.85 or lower, and moves back once the resolution recovers. A device that is struggling therefore sheds detail on the stock before it loses more resolution. A device that never reaches full detail never downloads a detail file.

**Whole-scene limit.** Visible cars are taken from the largest p down. Each keeps its level while the running totals stay inside the row's limits. Otherwise it drops a level, with far as the floor.

**Special cases.** In the cab view, the driven locomotive takes the highest level allowed whatever its size. A car outside the view, which only casts a shadow, draws far, or middle within 60 m of the camera.

**No popping.** Beyond the silhouette rule in 2.7.1:

- A car moves to a finer level at 1.1 times the threshold, and back to a coarser one at the threshold divided by 1.1.
- It changes level at most once every 0.5 s. A camera cut or a layout change picks again at once.
- The whole car switches in a single frame, never part by part.
- The levels share their atlases and map slots. The middle and far levels use half-size copies, and once the detail file arrives every level samples the full-size maps in place of those copies. Shading therefore does not jump.
- If Q1's captures still show a pop, T13 adds a 0.25 s screen-door cross-fade as a follow-up, measured against 2.7.4.

#### 2.7.3 Budgets per level

Triangles count visible meshes, with one seating group shown. Draw calls are mesh nodes, before the shadow pass doubles them.

| Id | Full triangles | Full draw calls | Middle triangles | Middle draw calls | Far triangles | Far draw calls |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `northern` | 300,000 | 96 | 46,000 | 42 | 10,000 | 16 |
| `northerntender` | 80,000 | 32 | 14,000 | 14 | 3,000 | 6 |
| `daycoach` | 90,000 | 40 | 18,000 | 16 | 4,000 | 6 |
| `observation` | 100,000 | 44 | 18,000 | 16 | 4,000 | 6 |
| `widecab` | 180,000 | 64 | 36,000 | 28 | 8,000 | 10 |
| `hopper` (loaded) | 30,000 | 16 | 10,000 | 8 | 2,000 | 4 |

Maps are embedded as KTX2 (`KHR_texture_basisu`). Colour, roughness and lettering maps use ETC1S. Normal maps use UASTC with zstd, because ETC1S artifacts show badly on normals. Lettering and heralds may use UASTC if the visual review shows ETC1S artifacts on them. Normal maps carry hard-surface detail (seams, rivets, louvres and bevels), and grain and noise belong in the colour maps, which compress far better. Lettering and heralds live in the base file at full size, so every level reads them. The shared 256² patina stays.

| Id | Maps in the detail file | Maps in the base file | `<id>-detail.glb` | `<id>.glb` |
| --- | --- | --- | ---: | ---: |
| `northern` | two 2048² colour (boiler, smokebox and running boards; cab and backhead), one 1024² normal | the colour maps at 1024², the normal at 512², one 1024² lettering, herald and number boards | 5.75 MiB | 1.80 MiB |
| `northerntender` | one 2048² colour, one 1024² normal | colour at 1024², normal at 512², one 512² lettering | 2.55 MiB | 0.80 MiB |
| `daycoach` | one 2048² colour (body), one 1024² colour (interior), one 1024² normal | colour at 1024² and 512², normal at 512², one 512² lettering | 2.75 MiB | 0.95 MiB |
| `observation` | as `daycoach` | as `daycoach`, with the drumhead herald in the lettering map | 2.85 MiB | 0.95 MiB |
| `widecab` | one 2048² colour (body and cab), one 1024² colour (cab interior), one 1024² normal | colour at 1024² and 512², normal at 512², one 512² lettering | 3.95 MiB | 1.30 MiB |
| `hopper` | one 1024² colour, one 512² normal | colour at 512², normal at 256², one 512² lettering | 0.85 MiB | 0.45 MiB |

The byte caps are measured rates with no rounding down. Geometry packs to 13 bytes a triangle at full detail (16 for the boxy tender), 15.5 at middle and 21 at far. A map is budgeted at 0.70 MiB for ETC1S at 2048², 0.20 at 1024² and 0.07 at 512², and at 0.60 MiB for UASTC at 1024² and 0.20 at 512², with lettering at 0.30 and 0.10. Every file stays under the build's 6 MiB limit for a single file.

#### 2.7.4 Whole scene

- **Stock on screen:** the limits in the table in 2.7.2, which the picker holds at every camera. Interpolating 2.7.6, 750,000 triangles and 400 draw calls cost about 3 ms a frame in WebKit on the M2, and 1.2 million about 5–6 ms. Lichtensee itself takes 9.5–14 ms before the laptop heats.
- **Sprites and particles:** at most 8 more draw calls.
- **Smoke and steam:** each emitter is one `Points` draw call with a procedural disc and no texture. A steam engine has at most 96 stack particles, 32 for the cylinder cocks and 16 for the whistle. Economy quality halves those. A diesel keeps today's 54. Point size is capped at 96 px on phones and in Economy, and at 256 px on a desktop in Auto, Fine and Studio, where Auto steps the cap down to 96 px with its adaptive scale. The scene holds at most 400 particles.
- Cab-only parts may sit under a `Cab` empty so that T8 can hide them outside the cab camera.
- Following the rails (2.5) costs each car one cloned `Chassis` material and one depth material. It adds no shader program, node or draw call.

#### 2.7.5 Packing, decoders and download size

- **Packing (T12).** Blender exports a raw GLB with PNG maps to `output/stock/raw/<id>.glb`, and `tools/stock/pack.mjs` writes the two packed files into `public/stock`. It uses `KHR_meshopt_compression` and `KHR_mesh_quantization` with float positions, 8-bit normals and colours, and float texture coordinates. Float positions cost 1–4 % more than 16-bit ones and leave every mesh node without a transform, so tests and the warp read vehicle coordinates as they do today. It keeps every named node, marker and material and encodes the maps as above. The suggested tools are glTF Transform with the meshoptimizer encoder, and ktx2-encoder for BasisU. All three are MIT licensed and pinned as devDependencies, so a build makes no network call once they are installed. Every packer, for scenery too, ends with `tools/squeeze.mjs`. It codes the vertices with version 1 of the meshopt codec, stores equal buffers once and compresses UASTC levels harder. No vertex or texel changes, and it saved 2 MiB across the 24 packed files. gltfpack 1.3 and ktx2-encoder 0.6 each gave identical bytes on two runs, so the rule of two matching builds holds.
- **Decoders (T13), all served from the site's own origin.** The meshopt decoder is bundled, with its WebAssembly inside the module, and decodes on the main thread with no workers. `KTX2Loader` uses the BasisU transcoder (`basis_transcoder.js` and `.wasm`) copied from three 0.187.0 into `public/basis/`, under Apache-2.0. A test checks that the copies match `node_modules`. The transcoder runs in a same-origin worker file, never a `blob:` URL. The Content-Security-Policy gains only `script-src 'self' 'wasm-unsafe-eval'` and `worker-src 'self'` (D9).
- **Build size.** The stock allowances total 24.95 MiB (6.25 MiB of base files and 18.70 MiB of detail files). The six American vehicles use 17.4 MiB. The tipple and trackside models use 4.2 MiB, the rock, portal and ground plants 0.6 MiB, and the woods 4.66 MiB (2.7.7). With the scenery, stock, decoders and all other files included, K1b measured 44.63 MiB with 414.45 KiB of gzipped JavaScript. The targets are 45 MiB and 415 KiB, within the hard caps of 46 MiB and 480 KiB (D7).
- **What a player downloads.** Stock loads only for the vehicles a layout shows. A laptop opening Laurel Gap fetches 6.8 MiB of base files and decoders before its trains draw, then up to 18.7 MiB of detail files in the background. Phones and Economy fetch the 6.8 MiB and never a detail file. meshopt data about halves again if the host gzips `.glb` responses (the Northern measured 1.97 MiB packed and 0.97 MiB gzipped), while KTX2 barely shrinks.
- **Memory.** With every full level loaded, expect about 40 MB of geometry and 25–40 MiB of maps on the GPU. ETC1S transcodes to 4 or 8 bits a texel and UASTC to 8. Phones hold about 10 MB of geometry and 8 MiB of maps. A 2048² map decoded from PNG would take 21 MiB on its own.
- **Later expansions (D4).** At this standard, Old West and City would each add about 25 MiB to the build, though not to each player's download. A whole-build cap would pass 80 MiB by the third world. Per-world loading fixes that: a core budget for the app and the Swiss worlds, a budget for each world's own files, and scenery maps loaded when a world opens rather than at start. Packing today's five GLBs the same way would save about 4.6 MiB. It changes shipped files, so it is its own PR after 2.0.0, with before-and-after captures.

#### 2.7.6 How the numbers were measured

A dev-only stress scene, which is not committed, ran the real `Railway` on Lichtensee with its terrain, forest, village, sun shadows and lens pass. It hid Lichtensee's four vehicles and placed both Laurel Gap consists on and beside the viaduct as box stand-ins. Each stand-in had the candidate triangles, draw calls and materials, a cloned livery for each car, and cast and received shadows. Each figure is the median of three pairs of 24-frame bursts, drawn back to back with one sync per burst. Each pair alternated without and with the stand-ins, because this fanless laptop heats up and its absolute frame times drift by up to two times. The difference is what the budgets use.

Machine: Apple M2 MacBook Air (Mac14,2), 8-core GPU and 16 GB, on macOS 27.0, through Playwright 1.66.0. Other workers' browsers and a Blender build were running, and one CPU core was busy with another process. Desktop ran at 1680 × 871 at 2×, where Auto draws 2059 × 1067 with 4× MSAA at its top level. Phone emulation ran at 390 × 844 at 3× with touch: Auto draws 604 × 1308, and Economy 390 × 844 with no multisampled target. None of this is real Safari or a real phone.

| Both trains at one level | Triangles, meshes | WebKit 27.2 desktop | Chromium 160 (Metal) desktop | WebKit phone, Auto | WebKit phone, Economy |
| --- | --- | ---: | ---: | ---: | ---: |
| Lichtensee alone (baseline, ms) | — | 7.2–24 | 9.6–17 | 4.3–5.8 | 3.4–3.8 |
| Far set | 42,000, 58 | +0.1 | +2.0 | +0.2 | +0.4 |
| Today's caps, all cars | 205,000, 182 | +0.3–0.6 | +1.2–2.3 | +0.3–0.5 | +0.8 |
| Provisional full | 890,000, 312 | +3.0–5.8 | +2.9–5.1 | +1.0–1.4 | +1.1–1.8 |
| Full, twice the triangles | 1,790,000, 312 | +8.2 | +4.8 | — | — |
| Full, four times the triangles | 3,600,000, 312 | +9.8 | +6.8 | — | — |
| Full, twice the draw calls | 880,000, 624 | +5.4 | +3.7 | — | — |
| Full, four times the draw calls | 880,000, 1,248 | +5.2 | +4.2 | — | — |
| Full with 2048² maps on every car | 890,000, 312 | +3.5 | +3.7 | — | — |

For today's caps the ranges cover the photo, follow, close, cab and overview cameras, and for the provisional full set every camera but overview. The other rows use the photo camera. The baseline is lowest in the cab and rises through a run as the laptop heats. What follows from the table:
- Triangles dominate the cost of full detail, at about 3.5–4 ms per million stock triangles in WebKit including the shadow pass.
- Draw calls up to about 600 add under 2.5 ms, but at 1,248 Chromium spent 4.3 ms a frame on the CPU.
- 2048² maps cost no frame time. Their cost is download and memory.
- The phone figures run on the M2's GPU, so they cannot size the phone level. Phones are held to the cost of today's stock instead, and the owner's phone check (5.4) is the real test.

Bytes came from packing the five shipped GLBs and B2's work-in-progress Northern and tender. Today's files carry 44 bytes a vertex, or 53–71 bytes a triangle. Packed, B2's 155,000-triangle Northern fell from 7.9 MiB to 1.97 MiB, which is 12.7 bytes a triangle. Maps came from CC0 photographs, a worst case, and from a drawn hard-surface normal map and lettering atlas, a best case.

| Map | PNG | ETC1S | UASTC with zstd |
| --- | ---: | ---: | ---: |
| 1024² photograph, colour or normal | 1.9–2.6 MiB | 175 KiB | 1.3 MiB |
| 2048² photograph, colour or normal | 5.0–8.1 MiB | 0.55–1.05 MiB | 4.5–4.8 MiB |
| 1024² drawn normal map | 67 KiB | — | 74 KiB |
| 1024² drawn lettering | 85 KiB | 27 KiB | 80 KiB |

#### 2.7.7 The woods

K1 held the whole forest to 65,000 triangles at every setting. That is what a phone can spare from its 150,000 once shadows are drawn, and on 2,400 trees it is 27 triangles each: flat clumps on bare poles, which the owner turned down on Laurel Gap. A laptop has room for ten times as much, so since K1b the budget follows the setting, as the stock's does in 2.7.2. The rows are the same three.

| Row of 2.7.2 | Triangles of trees and shrubs in the picture | Whole trees within | Trees of boughs within | Full ledges within |
| --- | ---: | ---: | ---: | ---: |
| Studio, Fine | 600,000 | 90 m | 145 m | 90 m |
| Auto on a laptop, desktop or tablet | 380,000 | 90 m | 145 m | 65 m |
| Economy, a phone on Auto, and Auto at 0.85 or lower | 65,000 | none | 145 m | 22 m |

The distances hold for a full-grown tree and a lens of 40°. A longer lens carries them further in proportion. All pictures of a kind have the same number of pixels, so the picture of a young tree is sharp sooner, and the tree changes its levels nearer to the camera. Shrubs and saplings have so few boughs that they keep them twice as far as that.

- **Three levels.** A whole tree has every limb and a card for each spray of leaves, 2,800–6,300 triangles. A tree of boughs has a card for each leafy branch, 680–960. Everything further off is one square, two triangles, that shows a picture of the whole tree with its depth, so crowns still meet and shade one another. A tree that changes level in view crosses over pixel by pixel within a third of a second. One that comes into view, or a camera that jumps, finds the right level at once.
- **Where they change.** Boughs end at 145 m, not further out, because there the pictures look better: every leaf of the tree was in front of the camera that took them, and boughs of 128 pixels show as flat pads. Much nearer than that, a picture comes apart into its layers.
- **Nearest first.** When the trees in the picture would cost more than the row allows, whole trees take at most half of it, the nearest first, then boughs, and the rest stay pictures.
- **Half for the trains.** The woods take about half of each row, so a train at full detail and a closed forest fit in one picture. By the rate in 2.7.6 the Studio share costs about 2 ms a frame on the M2.
- **Drawn first.** A closed wood hides most of the ground it stands on, so it is drawn before everything else, near trees before far ones, and the graphics card skips what they cover.
- **Shadows cost the same everywhere.** The pictures alone cast them, at two triangles a plant. Near the camera they take the shape of the crown, so that bough shades bough, and further off they are flat boards.
- **Few buffers and maps.** Buffers and textures are what 5.2 counts after triangles. All models of a level lie in one mesh and all plants of a level in one buffer, and every picture is on one of three sheets.
- **Files.** `public/woodland/woodland.glb` (3.0 MiB) holds boughs, pictures and stone, and every device loads it when a layout first shows the woods. `woodland-detail.glb` (1.7 MiB) holds the whole trees and is fetched after the first picture, only where the row draws them.

### 2.8 Stand-ins and handoff

1. **T2** writes the contract tables above as data in `test/fixtures/rig.ts`: the nodes, markers, materials and budgets for each id. It also writes `standin(kind)`, which builds a Three.js group from `STOCK` and those tables out of boxes and cylinders, with the real names. The T7–T9 unit tests run against these stand-ins. `test/rig.test.ts` checks every GLB in `public/stock` against the same tables and skips an id that has no GLB yet. `scripts/stock-stats.mjs` prints the triangles, draw calls, materials, maps and bytes for each GLB.
2. **B1** exports blockouts through the real pipeline, with the right names, sizes, markers and materials and under 3,000 triangles each. They must pass `node --test test/rig.test.ts`, and dev and e2e builds show them. T7 uses them in the browser.
3. **B2–B5** replace each blockout in place. If the rig test passes, no TypeScript changes.
4. **Astra's handoff** for each B PR gives the generator command, the `stock-stats` output, two matching SHA-256 hashes from full builds, the `npm run verify` result, a private review capture (browser, version and M2 hardware named) under `output/`, and gaps. Astra edits nothing outside `tools/stock`, `public/stock` and the B rows in `docs/stock.md`.

## 3. Scenery and format contract

### 3.1 Gauge profiles

T1 adds a `GAUGES` table to `src/rail/types.ts`. A layout's gauge sets its track and the clearance its scenery keeps. It never limits which trains run there. Everything that depends on the gauge reads that table, and nothing hard-codes `GAUGE`.

| Property | `metre` (today) | `standard` |
| --- | --- | --- |
| Gauge | 1.000 m | 1.435 m |
| Sleepers or ties | 2.05 m, 2.36 m at switches, every 0.67 m | 2.59 m, 2.90 m at switches, every 0.50 m, timber |
| Ballast top, toe half-widths | 1.12, 1.69 m | 1.50, 2.25 m |
| Clear half-width (structures, scenery) | 2.2 m | 2.6 m |
| Clear height | 5.6 m | 5.6 m |
| Platform edge from the centre line | 2.2 m | 1.75 m |
| Parallel track centres (soft rail-tools note) | 4.4 m | 5.0 m |
| Tight-curve note | below 16 m | below 45 m |
| Catenary | Alpine and plain land | never |

The fit uses the swing of a chord across a curve: `P²/8R` inward at the middle and `(L² − P²)/8R` outward at the ends. At Laurel Gap's 45 m minimum a day coach swings 0.91 m in and 0.95 m out, which with its 1.53 m half-width stays under 2.6 m, and the Northern's cab corners reach 2.57 m. So the standard profile and Laurel Gap's curves keep the American stock clear of its own scenery.

**Overhang is accepted.** On Lichtensee's 23 m entry curves the same coach swings 1.78 m in and may pass through platforms, masts, parapets or tunnel linings. That is allowed.

- Nothing refuses, stops or moves a train because of its gauge, its overhang or a vehicle's `curve`.
- The notes are soft and never block. The rail tools show the tight-curve note above. When a train holds a vehicle whose `curve` is larger than the layout's tightest curve, the consist dialog (T10) shows "Long cars overhang on this layout's tightest curves".
- The American stock is at most 4.95 m high, so it passes under the 5 m contact wire. The catenary masts stand 1.9 m from the centre line and clear its 1.72 m half-width on straight track.
- A Swiss train on Laurel Gap runs without catenary, as it does in Wintertal.

### 3.2 Scenery kinds and themes

`SCENERY` rows gain `theme: 'alpine' | 'appalachian' | 'oldwest' | 'city' | 'shared'` and `ready`. Old West and City have no kinds yet. T1 appends the new ids to the end of `objects`, so the existing plate positions in `scenery.png` stay put.

- **Existing kinds.** Pine, larch, birch, boulder, station, chalet, church, inn, shed, van and lamp are Alpine. Shrub, platform, bench, traveller, luggage and fence are shared.
- **New kinds**, all Appalachian. "Cost" is the cap in station equivalents, where one station is 54,000 vertices. Each K PR measures the real vertex count and writes it into `PIECE_COST`. Instanced kinds cost nothing, as trees do now.

| Id | Label | Group | Built in | Cost cap | Placement |
| --- | --- | --- | --- | ---: | --- |
| `oak` | Oak | trees | `tools/woodland` (Blender) | 0 | like birch, 18 m |
| `maple` | Maple | trees | `tools/woodland` (Blender) | 0 | 15 m |
| `poplar` | Tulip poplar | trees | `tools/woodland` (Blender) | 0 | straight trunk, 24 m |
| `laurel` | Laurel | trees | `tools/woodland` (Blender) | 0 | shrub. The seed picks mountain laurel or rhododendron |
| `outcrop` | Sandstone outcrop | trees | `tools/woodland` (Blender) | 0 | blocky, bedded, set into the slope |
| `coalpile` | Coal pile | details | `tools/woodland` (Blender) | 0 | black heap, no clearance to buildings |
| `depot` | Brick station | buildings | `village/appalachian/depot.ts` | 1.0 | faces the line, platform edge at 1.75 m, canopy 36 m |
| `tipple` | Coal tipple | buildings | B6's `public/village/tipple.glb` (Blender), loaded by `village/appalachian/tipple.ts`, with K3's procedural stand-in until B6 lands | 0.85 | `straddle: true`. Snaps centred over the nearest siding with the legs outside the 2.6 m clearance |
| `camphouse` | Company house | buildings | `village/appalachian/camphouse.ts` | 0.22 | level site. The seed picks paint and porch |
| `store` | Company store | buildings | `village/appalachian/store.ts` | 0.45 | |
| `chapel` | Clapboard church | buildings | `village/appalachian/chapel.ts` | 0.50 | |
| `tank` | Water tank | details | `village/appalachian/tank.ts` | 0.15 | faces the line, spout over the track edge |
| `signal` | Signal | details | `village/appalachian/signal.ts` | 0.03 | faces the line |
| `mailcart` | Mail cart | details | `village/appalachian/mailcart.ts` | 0.015 | rests on platforms |
| `crossbuck` | Crossing sign | details | `village/appalachian/crossbuck.ts` | 0.011 | |

**Tray (T4).** A segmented control at the head of the scenery tray chooses the theme. It lists only themes that have ready kinds. It opens on the layout's own theme: Alpine for alpine, plain and winter land, and Appalachian for appalachian land. Within a theme the existing trees, buildings and details groups stay, and the shared kinds come at the end of their group. Switching theme never changes the selected kind on its own. Every control is at least 44 px on coarse pointers. A plate beyond the width of the loaded strip shows its Lucide mark, so new kinds stay usable before K5.

### 3.3 Bridge styles

`Track` gains `style?: 'arch' | 'steel' | 'timber'`, which is allowed only with `structure: 'bridge'`. Leaving it out means arch. T4 shows the style choices beside Ground, Bridge and Tunnel once a style is ready. Each style builds its deck to the layout's gauge.

| Style | Form | Cost (weighted metres for each metre) |
| --- | --- | ---: |
| `arch` | today's stone arch viaduct | 4 (today's `STRUCTURE_COST.bridge`) |
| `steel` | towers of four battered legs on concrete footings, 9–12 m tower spans alternating with 18–24 m deck girders. Below 8 m of height, deck girders on concrete piers | 4, provisional |
| `timber` | bents every 4.6 m with four to six posts, sway bracing and stacked bents above 12 m, caps, stringers, guard timbers, a walkway and water barrels. Up to 25 m high | 5, provisional |

`STRUCTURE_COST` stays as it is, and a new `BRIDGE_COST` table keyed by style prices bridges. T5 and T6 measure the vertices each style generates for a metre of deck at a reference height, 25 m for steel and 12 m for timber, against the arch at the same height. They write the measured weights and update `test/library-budget.test.ts` and [library](../library.md#render-budget). Each track builds its own structure, so two bridge tracks closer than 8 m would overlap. Laurel Gap avoids this, and T3's rail tools warn about it.

### 3.4 Layout format 2

**Decision: bump the format to 2, and have the writer stamp the lowest format that can hold the layout.** A layout that uses nothing new is still written as format 1, byte for byte as today.

- Trestle 1.1.2 already refuses any unknown field or value. So optional fields alone would not help old builds, which would fail with a confusing "unexpected field" message. With the bump, an old build says "This layout uses format 2 from a newer Trestle."
- Writing format 2 for every layout would make every layout saved after the upgrade unreadable if the producer rolled the site back with Publish Trestle. Stamping the lowest format keeps untouched layouts, exports and saved shelf records opening in 1.1.2.
- The reader stays strict. It repairs nothing, and format 1 still means exactly what 1.1.2 accepts.

| Field | New values | Absent means | Needs format |
| --- | --- | --- | --- |
| `version` | 1 or 2 | — | stamped by `encodeLayout` |
| `land` | `appalachian` | — | 2 |
| `gauge` (new, optional) | `metre`, `standard` | metre | 2 when present |
| `network.tracks[].style` (new, optional) | `arch`, `steel`, `timber` | arch | 2 when present |
| `trains[].vehicles[]` | the seven ids in 2.1 | — | 2 |
| `pieces[].kind` | the fifteen ids in 3.2 | — | 2 |

Rules for T1:

1. `FORMAT = 2` is the newest format this build reads. A frozen `FORMAT_1` vocabulary in `src/library/layout.ts` lists the lands, vehicles, kinds and structures 1.1.2 knows. Later PRs never edit it.
2. `formatFor(layout)` returns 2 when the layout uses any field or value outside `FORMAT_1`, and 1 otherwise. A new id is therefore format 2 automatically. `encodeLayout` writes `version: formatFor(layout)` in its existing first position. `validateLayout` returns the version it read.
3. A format 1 file that uses anything from format 2 is refused, for example `layout.trains[0].vehicles[0] "northern" needs format 2.`
4. The tender rules in 2.6 hold, `vehicles[0]` must have the locomotive role, and `style` appears only on bridges. No rule checks a vehicle's gauge or overhang against the layout.
5. The shelf record header (`format: RECORD`, `version: 1`) is a separate format and does not change.
6. `Layout.version` becomes `1 | 2`. Built-in makers keep their literal (`lichtensee()` stays 1, and `laurelgap()` is 2).

**Tests T1 adds.** Before changing any code, export `test/fixtures/format1/` from `main` at `a65613f`: Lichtensee, Wintertal, a blank board, and a built layout with curves, a junction and diamond, switches, a lane, a flatten stroke and a moving train with a saved route. Add one 1.1.2 shelf record (header and body). Then test the following.

- Each fixture parses and re-encodes byte for byte.
- The shelf record lists and opens.
- A format 2 sample with gauge, styles, every new vehicle and kind round-trips and encodes with `"version":2` first.
- Each refusal names its field: format 1 with new ids, a lone tender, an engine without its tender, a tender in the lead, a style on ground or tunnel, an unknown style.
- Every vehicle validates on both gauges, for example a Swiss train on a standard-gauge board and the Northern on Lichtensee's tightest curve.
- The budget charges each style its weight.
- In e2e, importing each fixture through the Layouts dialog opens and runs it, and exporting and re-importing a standard-gauge board with a steel bridge restores it after a reload.

### 3.5 Laurel Gap targets (L1)

| Item | Target |
| --- | --- |
| Board | about 600 × 420 m, `land: 'appalachian'`, `gauge: 'standard'`, no catenary |
| Passenger loop | about 1.5 km. Crosses the river gorge on the steel trestle viaduct, 200–240 m long with the deck about 30 m above the water (the water table is y = 0), and runs through a ridge tunnel of at least 120 m and past layered sandstone cuts |
| Coal loop | about 1.2 km, low along the river. A short deck-girder crossing passes under the viaduct. It runs beside the passenger loop as double track at 5.0 m centres past the depot, so the two loops never share track and both trains run together |
| Branch | from the coal loop up a hollow, over a 60–90 m timber trestle 10–14 m high, to the tipple siding |
| Geometry | radius at least 60 m on the loops and 45 m on the branch. Grades at most 2.0 % on the loops and 3.5 % on the branch |
| Trains | a passenger train (`northern`, `northerntender`, two `daycoach`, `observation`) and a coal train (`widecab`, six `hopper`), both moving at opening. The passenger train opens on the viaduct, so the `gorge` and `night` cameras and the cover show it |
| Town | the depot with its canopied platform, store, chapel, 10–14 company houses stepped up a hillside on flattened terraces, the tipple over the siding with coal piles, the water tank, signals, crossing signs at a road crossing, and a mail cart |
| Planting | about 1,200 trees in the section 4 mix, none of them between a train and the game's cameras (owner, 27 December 2026), laurel thickets on steep banks, outcrops on the ridges. A closed canopy on slopes, with species in ecological drifts: red maple by water, poplar on lower slopes and in coves, oak on ridges, hemlock in ravines with laurel and rhododendron beneath ([look](laurelgap-look.md#colour-and-value)) |
| Budget | at most 20 station equivalents, 12 vehicles, 5,000 weighted track metres and 4,000 pieces |
| Opening | golden hour. The overview frames the viaduct with the sun raking across its face |
| Cameras | exact positions for the ten review cameras, from the rules in the [look](laurelgap-look.md#layout-cameras) section 4, written into A3's table in `scripts/review-shots.mjs` and into `docs/laurelgap.md` |

## 4. Look and sound brief

The museum layout and photographs stay external references, linked in [references](../references.md) and never shipped. The tables are starting values to tune in review captures. The [Laurel Gap look](laurelgap-look.md) sets the art direction, the acceptance bar for each asset class, the fixed review cameras and the build verdict for each kit piece.

### 4.1 Palette

The palette values are perceived colours measured on a sunlit part of a capture, and leaf maps must be neutral: today's green leaf map turns the hemlock value almost black.

| Subject | Colours (sRGB) | Notes |
| --- | --- | --- |
| Canopy | red maple `#b8321f` `#d2461f`, sugar maple `#e07a1f` `#f0a12a`, tulip poplar `#e3b93a` `#c9a63a`, oak `#8c4a26` `#a35d2c`, holdouts `#6f7a3a`, hemlock and pine `#3f5a3c` | mix about 30 % maple, 25 % oak, 20 % poplar, 10 % green holdouts and 15 % evergreen, in drifts rather than evenly |
| Laurel and rhododendron | `#34472f`, undersides `#5b6b45` | evergreen, leathery, and darker than the canopy |
| Bark | `#6b6359`, poplar `#8a8476` | |
| Ground | dry grass `#9a8a4f`, leaf litter `#8a5a2b` `#a4662f`, moss `#4f5a32`, clay paths `#a0704a`, coal dust near the tipple `#2b2826` | litter thickens under trees |
| Rock | sandstone `#c2a57a` `#a88760`, rust bands `#9a6a45`, shale partings `#6c6862`, coal seam `#2a2725` | strata as in 4.2 |
| River | shallows `#4c5a3e`, deep `#2f3a30` | reflects the canopy |
| Track and structures | ties `#5d4b3c` in varied tones, ballast `#8a8178`, steel trestle `#2f3133` with rust streaks, concrete `#a8a196`, timber `#3e3229` weathering to `#6b5a46`, portals in cut sandstone | |
| Sky at golden hour | sun `#ffb86b`, zenith `#7f9fc9`, horizon haze `#f0c99a`, ridges from near to far `#5d6f86` `#7486a0` `#8c9cb4` `#a7b4c8` | the Blue Ridge haze |
| Rolling stock | engine black `#1c1c1b`, Tuscan red `#6f2a20` (the default `Enamel` for the passenger set), gold lettering `#c6954c`, diesel and hoppers in coal black `#1d1e20` | T10 adds Tuscan red and Coal black swatches |

### 4.2 Rock strata

On Appalachian land, T11 bands steep terrain (slope above about 35°) and the cut faces in the soil shader by world height. Beds are 0.4–1.6 m thick and chosen by a hash of the bed index. They dip at most 4°, so the band height runs `y + 0.04x`. Between beds sit thin shale partings of 0.10–0.20 m, slightly recessed by bending the normal, with a small ledge at the top of each bed. One 0.3 m coal seam crops out near the tipple. Everything is procedural over the existing `rock` map, with no new download. If the review shows that a scan is needed, at most two CC0 maps of 1 MiB in all can be added, recorded in [materials](../materials.md), `tools/materials.sh` and the checksums, and loaded only when Appalachian land opens.

### 4.3 Light and sky

- `openingHour` returns about 0.8 on Appalachian land, between the day and sunset palettes of `Sky.setTime`, tuned in review. The sun sits 8–12° high, with long shadows and warm light raking the trestle.
- Foliage carries a back-light or translucency term for golden hour, so backlit crowns glow at the edges.
- The sky replaces the Alps backdrop on Appalachian land with a procedural gradient and four ridge silhouettes from one-dimensional noise, 1.5–5° above the horizon in the ridge colours, with haze toward the horizon.
- For reflections, render that sky once into an environment map with `PMREMGenerator`. Keep `alps.jpg` only if close-ups of the glossy stock show no Alpine peaks.
- At night the firebox, lamps and cab glow carry the scene, as Wintertal's lamps do. No extra lights.

### 4.4 Sound

Everything is synthesised with Web Audio oscillators, noise buffers and filters. Trestle ships no recordings and makes no requests. T9 maps each `voice` in `STOCK` to its sound, and existing voices stay as they are.

| Sound | Synthesis | Timing and control |
| --- | --- | --- |
| Steam chuff | each beat is band-passed noise (centre 240 Hz plus 9 Hz for each m/s, Q 1.1) with a 58 Hz, 40 ms thump. Attack 6 ms. Decay 140 ms at walking pace, shrinking to 45 ms at speed. Alternate beats vary by ±8 % for the uneven beat of a real engine. Above 7 beats a second it crossfades into a band-passed roar modulated at the beat rate | four beats for each driver turn, from the same travel and driver radius the wheels use (`travel / 0.889`), scheduled 120 ms ahead on the audio clock because `update` runs at most every 26 ms. The level follows throttle. At throttle 0 there are no beats, only a rod knock each turn and a drift hiss. T8 puffs the stack on the same beats |
| Steam at rest | an air-pump pant of two thumps every 1.6 s, blower hiss and a faint dynamo whine | while stopped |
| Whistle | three chimes at 262, 311 and 392 Hz. Band-limited sawtooth through resonant band-passes (Q 6), with 12 % breath noise and a scoop up from −40 cents over 90 ms | 1.4 s for each press, through the tunnel echo path. The pedal reads Whistle |
| Steam bell | struck bronze, f0 740 Hz with partials at 2.0, 2.76, 5.40 and 8.93 times f0, decays from 1.6 s down to 0.3 s, and a clapper tick | one strike every 0.85 s while the Bell pedal is on |
| Diesel prime mover | a four-stroke V16 rumble from 24 Hz at idle to 52 Hz at full throttle, in eight notches with 1.2 s ramps. Harmonics at 2, 3 and 4 times, firing-pulse noise, and a quiet 1.8–6.2 kHz turbo whine | follows throttle |
| Multi-chime horn | five chimes at 277, 330, 370, 440 and 554 Hz, an original chord. Sawtooth through formant band-passes, ±3 cents of detune, onsets spread over 0–25 ms and a scoop from −60 cents over 70 ms | 1.3 s for each press. Louder and wider than No. 241 |
| Diesel bell | the bell model at f0 880 Hz | one strike every 0.6 s |

Every one-shot sound disconnects its nodes when it ends, as today. Each voice holds at most 48 live nodes. Muting fades and suspends the context, and that silences the bell as well.

## 5. QA plan

### 5.1 Tests each pull request adds

Every PR passes `npm run verify`, the Chromium suite and the WebKit smoke tests in CI. A visible change also needs an inspected capture in a real browser, kept private.

| PR | Unit tests | Browser tests | Capture |
| --- | --- | --- | --- |
| T1 | format suite in 3.4, totality of every registry (each kind has a `SCENERY` and `MARKS` row, each vehicle a `ROSTER` row), `preview` hides unready ids in production | import the format 1 fixtures, production build shows no new id | — |
| T2 | the rig tables against the stand-ins, the wheel, bounds and assets tests by gauge and rig for every id that has a GLB, and `Chassis` only on parts centred on the centre line | — | — |
| T3 | rails, ties and ballast for each gauge, clearance, soft notes that never refuse an edit, no catenary on standard gauge | lay track on a standard-gauge board | standard and metre track side by side on the `twin`, Safari 27, M2 |
| T3b | blank board in each gauge | create a standard-gauge board | dialog at 390 × 844 in emulation |
| T4 | theme filtering, shared kinds, plate fallback | theme switch, 44 px targets with touch emulation, keyboard focus, style picker | tray at 390 × 844 and 1366 × 850 |
| T5, T6 | deck at rail level, tower and bent spacing, vertex count for each metre, budget weights | lay each style | arch, steel and timber over the same gap on the `twin`, Safari 27 |
| T7 | drivers roll with travel, side rods within 1 mm of the crank pins, main rod length constant to 1 cm, crosshead on its guide, valve gear pins within 1.5 cm, trucks on the rail at a 45 m radius, `offset` and `trucks` in `trainPoses`. The warp puts every model's treads within 1 mm of the rails on both gauges, keeps axles continuous, moves the rods by Δ, and matches in the shadow pass | a Swiss train on a standard-gauge board, and the Northern stand-in on Lichtensee | wheels on the rails at both gauges, rods at four phases |
| T8 | emitters at the markers, particle caps for each quality, firebox against throttle and night, mph and psi dials, the No. 241 fallback outlet | night run with no console errors | day smoke, night firebox, cab |
| T9 | four beats for each turn at 2, 8 and 20 m/s, none at throttle 0, horn and whistle partials, bell period, nodes released | `scripts/check-sound.mjs` rows for each new voice in WebKit and Chrome, Bell pedal and key N | measured table in [sound checks](../sound-checks.md) |
| T10 | pairing on add, remove and move, every vehicle in the roster on every layout, the overhang note, a profile for each kind. `test/every-train.test.ts` places a train led by each locomotive with every car kind behind it on every bundled layout and both blank boards, then runs it for 120 simulated seconds: it validates, stays on the track and never stalls | build a steam train on Lichtensee and a Swiss train on a standard-gauge board, remove the tender | consist dialog with the overhang note |
| T11 | opening hour, strata bands repeatable from the seed | open an Appalachian board | golden hour and a strata cut on the `twin` |
| K1–K4 | each model inside its footprint, vertex count under its cap written into `PIECE_COST`, tipple straddle rule, depot lift | place each kind | bench and `twin` shots from A3's script, not through the study page, which has an Alpine backdrop and no terrain |
| K5 | plate count matches `objects`, strip size | tray plates for every kind | the strip |
| B1–B5 | `test/rig.test.ts` and `test/vehicles.test.ts` for the id, matching hashes from two builds | — | review sheet, private |
| L1 | `test/laurelgap.test.ts`: both loops lap without conflict in both directions, the branch and siding, radius and grade limits, trains fit, budget, water under the viaduct, tunnel cover, level terraces. Laurel Gap joins the every-train test | — | all ten cameras on `laurelgap` against `twin` |
| L2 | gallery entry, cover present, every flag ready | `@smoke` in WebKit: open Laurel Gap, run, cab view, Build > Trains lists the new stock, the tray shows Appalachian, a Swiss train runs on Laurel Gap and the Northern runs on Lichtensee | cover, Safari 27 run |
| Q1 | — | stress and Safari checks in 5.2, and the owner's phone check in 5.4 | text record |

### 5.2 Performance and memory

Q1 measures Laurel Gap against Wintertal in the same run on the same machine, and the WebGL figures already recorded in [the stress test](../stress-test.md) are the baseline.

| Check | Tool | Limit |
| --- | --- | --- |
| Build size | `npm run build` (`scripts/budget.mjs`) | The expansion targets at most 45 MiB and 415 KiB of gzipped JavaScript. Hard caps remain 46 MiB and 480 KiB (D7) |
| Each GLB | `test/rig.test.ts`, `scripts/stock-stats.mjs` | the table in 2.7 |
| Layout budget | `test/laurelgap.test.ts` | the targets in 3.5 |
| Frame rate, Safari | `scripts/check-safari.mjs` in Safari 27 on the M2, 1680 × 871, Auto quality | median at least 55 fps and p95 at most 25 ms in the overview and following cameras |
| Frame rate, phone emulation | `scripts/stress.mjs` in WebKit at 390 × 844, 3×, touch | median at least 45 fps |
| Physical phone | the owner's own phone, by hand (5.4) | the checklist passes with no stall, crash or unreadable control |
| WebGL objects | `scripts/stress.mjs` counters | textures at most Wintertal + 12, buffers at most 1.3 × Wintertal, programs at most Wintertal + 8. Flat after warm-up across 24 switches |
| Draw calls and triangles | `film.calls` and `film.triangles` at the five cameras | at most 1.3 × Wintertal at the same camera |
| JavaScript heap | Chrome heap during the churn | back within 10 MB of the start |
| Soak | `scripts/stress.mjs` run phase, 10 minutes for each train | on the track, no stall, simulation within 1 % of wall time |

### 5.3 The local test runner

A small local model can run these commands and report the raw numbers. Run one runner at a time, and check afterwards for orphaned commits. It never edits code, judges a capture, runs Blender or drives Safari by hand.

- `npm run verify`: test count, pass or fail, and the build and JavaScript sizes.
- `node --test test/rig.test.ts` and `node scripts/stock-stats.mjs`: the table in 2.7, filled in.
- `npm run e2e -- --project=webkit --grep @smoke` and `--project=chromium`: pass and fail counts with the failing titles.
- `node scripts/check-sound.mjs`: the measured rows.
- `node scripts/stress.mjs` with the Q1 options: load time, frame rates, WebGL counts and heap for each phase.
- `shasum -a 256 public/stock/*.glb` after each of Astra's two builds.

### 5.4 The owner's phone check

When Q1 starts, the producer asks the owner to run Laurel Gap on the owner's own phone. The producer provides the release candidate privately, because previews never go public. The owner reports the phone model, operating system and browser version, and anything that failed or felt slow.

1. Open Laurel Gap from the gallery in portrait. Note how long the first picture takes.
2. Let both trains run for five minutes. Note any stutter or stall, and whether the phone grows warm.
3. Drive the passenger train: throttle, brake, reverse, Whistle and Bell. Then switch to the coal train and sound its horn.
4. Open the cab view of the Northern and read its gauges.
5. Turn the time to night and look for the firebox glow and lamps.
6. In Build, add a Northern to a new train and check that its tender comes with it. Open the scenery tray, switch to Appalachian, and place an oak and a company house. Undo once.
7. Save, reload the page and reopen the saved layout.
8. Turn the phone to landscape and repeat step 3.
9. Open Lichtensee and run the Northern there.

Check that every button stays reachable and at least 44 px wide throughout.

## 6. Road name

**Decided by the owner: Ridge & Hollow Railroad, reporting mark RHRR.** The railroad is fictional. Its trains share the prototypes' shapes and colours, and carry none of the Norfolk & Western or Norfolk Southern names, heralds, lettering styles or numbers.

**Checks, 18 December 2026.** An exact-phrase web search for "Ridge and Hollow" or "Ridge & Hollow" railroad found no railroad, past or present. The raw text of Wikipedia's [list of R reporting marks](https://en.wikipedia.org/w/index.php?title=List_of_reporting_marks:_R&action=raw), read in full, has RHAX, RHBX and RHRX, all private car owners. It has no RHR, RHRR or RHRY and no "Hollow", and an exact-mark web search found no holder of RHRR. Railinc's [mark register](https://public.railinc.com/resources/mark-register), the authority on current marks, needs a Railinc account and was not checked. The Wikipedia list is unsourced in places and cites 2017 lookups. The two names not chosen, Sourwood Valley Railway (SVRY) and Laurel Gap & Western Railway (LGW), passed the same checks. LGW sits close to three real Laurel lines.

**Herald.** Two stepped ridgelines over a wavy river, in gold on a black square with clipped corners, with "R&H" beneath. It is original geometry or one embedded map (2.2). It is not a circle with a bar, like N&W's, nor a horse's head, like Norfolk Southern's.

| Vehicle | Livery and lettering | Number |
| --- | --- | --- |
| `northern` and `northerntender` | black, with a Tuscan red stripe edged in gold. "RIDGE & HOLLOW" in gold on the tender stripe, the number on the cab sides and number boards, and the herald on the nose | 917 |
| `daycoach` | Tuscan red with a black roof, and "RIDGE & HOLLOW" and the number in gold | 1501, 1502 |
| `observation` | as the coaches, with the herald on a lit drumhead at the round end and the car name "Laurel Gap" | 1590 |
| `widecab` | coal black with a white frame stripe, the herald in gold and white on the cab sides, and "RHRR" and the number in white | 515 |
| `hopper`, `emptyhopper` | black, with "RHRR" and the number in white | 3001–3006 |

**Numbers.** They avoid the J class (600–613) and Norfolk Southern's Dash 9-40CW series (8889–9978, from [Wikipedia](https://en.wikipedia.org/wiki/GE_Dash_9-40CW)). They also avoid famous preserved engines: N&W 475, 611, 1218 and 2156, C&O 614, Nickel Plate 765, Union Pacific 844, SP 4449, Southern 4501, and the SP&S Northerns 700–702. A web search for a 4-8-4 numbered 917 found none. The only 917 found was a Northern Pacific engine photographed around 1910. 701 was dropped because SP&S 701 was a Northern, sister to the preserved SP&S 700.
