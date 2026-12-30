# Asset ledger

Keep editable generators in source and compact optimized assets in the browser directory. No Git LFS, hosted fonts, external runtime asset calls or paid services. Use local scratch space under ignored `output/`. Never add photo references to the distribution. Record any downloaded assets with authors, exact links, license, changes and filenames here or in a linked manifest.

## Runtime notices

The version lock is in `package-lock.json`. Third-party license texts are in [notices](../public/notices/). Each notice is a byte-for-byte copy of the `LICENSE` file in the installed package. `vite.txt` is the Vite core section of `vite/LICENSE.md`, up to the licenses of dependencies that only the Vite tool itself bundles. `meshoptimizer.txt` and `ktx-parse.txt` copy the installed packages of the decoders that three vendors. `zstddec.txt` is zstddec's own [LICENSE](https://github.com/donmccurdy/zstddec/blob/a27805d09297d0d9ee70211f25a35c8d3c02f64f/LICENSE), downloaded unchanged on 21 December 2026. It carries the Zstandard BSD licence, which covers the Zstandard inside the Basis transcoder. The build leaves zstddec's own script out (`src/stock/no-zstd.ts`), because every shipped map is a Basis map that the transcoder unpacks. `test/package.test.ts` compares the installed copies with `node_modules` and checks the zstddec text.

| Source | Version | Use | License |
| --- | --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js) | 0.187.0 | Rendering and the GLB loader | MIT |
| [Lucide](https://lucide.dev/) | 1.91.0 | Control icons, inlined into the script bundle | ISC, Feather subset MIT |
| [Manrope](https://fontsource.org/fonts/manrope) via Fontsource | 5.3.2 | Interface type, Latin variable subset only | SIL OFL 1.1 |
| [Oswald](https://fontsource.org/fonts/oswald) via Fontsource | 5.3.1 | Condensed wordmark and plates, Latin variable subset only | SIL OFL 1.1 |
| [Vite](https://vite.dev/) | 8.4.2 | The small module preload helper that the build adds to the script bundle | MIT |
| Decoders vendored in Three.js 0.187.0: the [meshoptimizer](https://github.com/zeux/meshoptimizer) 1.1 decoder, KTX2Loader with [ktx-parse](https://github.com/donmccurdy/KTX-Parse) | 0.187.0 | `assets/decoders-*.js`, loaded only when a layout shows packed stock | MIT |
| [Basis Universal](https://github.com/BinomialLLC/basis_universal) transcoder, as built into Three.js 0.187.0 | 0.187.0 | `basis/basis_transcoder.js` and `.wasm`, run by `basis/basis_worker.js` | Apache-2.0, with its own notice in `basis/` |

The fonts are bundled from the npm packages and served with the build. No font is fetched from a font service.

## Shipped files

Everything under `public/` is copied into the build, the package and the public site.

| Files | Origin | License | Record |
| --- | --- | --- | --- |
| `materials/rock`, `grass`, `scrub`, `ballast`, `masonry`, `oak` and their `-n` normal maps | ambientCG scans, resized and recompressed by `tools/materials.sh` | CC0 | [Materials](materials.md) |
| `materials/alps.jpg` | Poly Haven Alps Field panorama, resized | CC0 | [Materials](materials.md) |
| `stock/*.glb` | Generated in Blender 5.2.1 from [tools/stock](../tools/stock/). All textures are procedural and embedded. No external URIs | Original | [Stock](stock.md) |
| `village/tipple.glb`, `village/tipple-detail.glb` | Laurel Gap coal tipple generated in Blender 5.2.1. Original geometry, lettering and one embedded procedural atlas per file | Original | [Build and inspect](../tools/scenery/README.md) |
| `scenery/rock.glb`, `portal.glb`, `undergrowth.glb`, `abutment.glb`, `trestle.glb` | Sandstone, tunnel portal, ground plants, bridge abutments, trestle timbers and bumping post of Laurel Gap, modelled in Blender 5.2.1. They carry no textures | Original | [Land kits](../tools/scenery/README.md#land-kits) |
| `village/trackside.glb`, `village/trackside-detail.glb` | Laurel Gap water tank, signal, crossing sign and mail cart generated in Blender 5.2.1. Original geometry, painted finishes and lettering in three embedded maps per file. Letters are set in Oswald | Original. Oswald under OFL | [Build](../tools/scenery/trackside/README.md) |
| `village/town.glb`, `village/town-detail.glb` | Laurel Gap depot, company houses, store and chapel generated in Blender 5.2.1. Original geometry, painted finishes and lettering. Three embedded maps in the first file serve both. Letters are set in Oswald | Original. Oswald under OFL | [Build](../tools/scenery/town/README.md) |
| `village/people.glb` | Seven townspeople of Laurel Gap in the dress of the 1940s, modelled and painted in Blender 5.2.1. One embedded procedural sheet. Nobody real is portrayed | Original | [Build](../tools/scenery/people/README.md) |
| `woodland/woodland.glb`, `woodland/woodland-detail.glb` | Trees, shrubs, sandstone ledges and coal of Laurel Gap, modelled in Blender 5.2.1. The sheets are renders of those models: sprays of leaves, leafy branches, bark, stone and 64 views of each tree | Original | [Build and inspect](../tools/woodland/README.md) |
| Alpine `village/*.webp` | Generated by [tools/village/surfaces.mjs](../tools/village/surfaces.mjs). Lettering is set in Manrope | Original. Manrope under OFL | [Village](village.md) |
| `routes/lichtensee.jpg` 680 × 425, `routes/wintertal.jpg` and `routes/laurelgap.jpg` 720 × 448 | Studio-quality WebGL renders of each route by [scripts/route-covers.mjs](../scripts/route-covers.mjs) in Playwright WebKit, captured at double size and downsampled once to JPEG quality 0.88 | Original | [Gallery recipe](running-review.md#gallery-recipe) |
| `scenery.png` 5120 × 120 | WebGL portraits of all 32 scenery kinds in registry order, rendered in Playwright WebKit by [scenery-plates.mjs](../scripts/scenery-plates.mjs) | Original game renders using the models and materials above | [Scenery plates](scenery-plates.md) |
| `scenery-summer.png` 480 × 120 | Green-leaf portraits of the oak, maple and poplar for land outside Appalachia, rendered with `scenery.png` by the same script | Original game renders using the models and materials above | [Scenery plates](scenery-plates.md) |
| `trestle.svg` | Hand-written vector emblem | Original | This page |
| `notices/*.txt` | License texts above | As listed | This page |
| `basis/basis_transcoder.js`, `basis_transcoder.wasm` | Byte-for-byte copies of `three/examples/jsm/libs/basis/` in three 0.187.0, made by [scripts/basis.mjs](../scripts/basis.mjs). `test/decoders.test.ts` compares them with `node_modules` | Apache-2.0, Binomial LLC | `basis/LICENSE.txt` and `basis/NOTICE.txt`, downloaded unchanged on 21 December 2026 from the [LICENSE](https://github.com/BinomialLLC/basis_universal/blob/2e18939796bfb0784e30d4ec0eb69a0554391b7c/LICENSE) and [NOTICE](https://github.com/BinomialLLC/basis_universal/blob/0e4cd3e4e520a786f8b08dad8dc5339983c88288/NOTICE) at those commits |
| `basis/basis_worker.js` | Three's `KTX2Loader.BasisWorker` with its constants, written by [scripts/basis.mjs](../scripts/basis.mjs) as a same-origin worker file instead of a `blob:` URL | MIT, Three.js | [Stock](stock.md#detail-levels) |

Alpine trees, sky, terrain, water and track are drawn at runtime from code and the materials above. The foliage textures of the Alpine forest are painted on a canvas at startup. All sound is synthesized with Web Audio oscillators and noise, with no recorded samples.

## Repository images that do not ship

The illustrations already checked into the repository are public. They stay out of the game build. Keep new review captures and the film local.

| File | What it is | Record |
| --- | --- | --- |
| `docs/gallery/drive.jpg`, `docs/gallery/driver.jpg`, `docs/gallery/workbench.jpg` 1366 × 850 | Playwright WebKit 27.2 captures of the production release candidate on an Apple M2, encoded as JPEG | [Release checks](release-checks.md) |
| `docs/gallery/crossing-study.jpg` 1130 × 706 | Playwright WebKit render on an Apple M2 from the staging harness | [First crossing](first-crossing.md) |
| `docs/gallery/cab-study.jpg` 1366 × 850 | Playwright WebKit 27.2 render of a production build on an Apple M2 | [Ride review](running-review.md) |
| `docs/gallery/winter.jpg` 1366 × 850 | Playwright WebKit render of the development build on an Apple M2 | [Wintertal](wintertal.md) |
| `docs/gallery/water.jpg` 1120 × 700 | Chrome 158 lake comparison on an Apple M2 in Studio | [Light on the water](water.md) |
| `Trestle.mp4` 1920 × 1080, private release only | Chrome 158 game renders and the in-game sound synthesizer, encoded with FFmpeg | [Showcase](showcase.md) |
| `docs/gallery/cab-night.jpg` 1366 × 850 | Playwright WebKit 27.2 render of the development build on an Apple M2, showing the working cab instruments at night | [Stock](stock.md#working-instrument-panel) |
| `docs/gallery/trestle.gif` 720 × 405, 10.5 s | Chrome 159 game renders at 1920 × 1080 from `node scripts/showcase.mjs --teaser`, halved in the page and encoded at 15 fps with gifski 1.34. The 960 px copy for sharing stays local | [Showcase](showcase.md#a-ten-second-gif) |
| `docs/gallery/layouts.jpg`, `docs/gallery/winter-night.jpg` 1366 × 850 | Chrome 159 with Metal captures of the production build on an Apple M2. The night view has the controls hidden | [README](../README.md#gallery) |
| `docs/gallery/mark-on-light.svg` | The Trestle mark from `public/trestle.svg` in a deeper brass that reads on GitHub's light theme | [README](../README.md) |
| `docs/gallery/phones.jpg` 1366 × 850 | Two Chrome 159 captures of the production build at 390 × 844 and 3×, with emulated touch, set side by side | [README](../README.md#gallery) |
| `tools/stock/review.jpg`, `tools/stock/freight-review.jpg` | Headless Chrome 158 review sheets of the stock on an Apple M2 | [Stock](stock.md) |
| `tools/village/proof.jpg`, `tools/village/winter-proof.jpg` | WebKit proofs of the village kit | [Village](village.md) |

All of them are unretouched renders of project assets. The only photographic content is the CC0 surface scans and panorama used as textures. None contains third-party artwork. Visual research stays external and is linked in [references](references.md).

## Checksums

[tools/materials.sha256](../tools/materials.sha256) records the downloaded ambientCG archives and the Poly Haven panorama, so a regeneration can detect upstream changes. Every package carries `app.sha256` with the SHA-256 of each app file it ships. Run `shasum -a 256 -c app.sha256` in an unzipped package to confirm that nothing changed after packaging. Each run of the Pages workflow lists the SHA-256 of every published file in its job summary. Each list covers only its own build. See [Package](package.md#public-site).

## Open gaps

- `scripts/route-covers.mjs` writes to `output/covers/`. Copying reviewed covers into `public/routes/` is a manual step. Browser, GPU and JPEG encoder differences change the bytes between runs.
- Regenerating the materials can change the shipped JPEG bytes, because the macOS encoder varies. Compare the images and update the release before shipping new bytes.
