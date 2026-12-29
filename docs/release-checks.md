# Trestle release checks

The sections up to [Laurel Gap](#laurel-gap-release-checks) record the 1.0 release. The last sections cover 2.0.0, which adds Laurel Gap.

The production game runs at [trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/). The [offline package](package.md) names its source revision. The [44 second film](showcase.md) shows both routes. The [guide](guide.md) explains how to drive and build.

![The Alpen Express crossing the viaduct](gallery/drive.jpg)

## What ran

On 14 December 2026 the team used a 16 GB Apple M2 MacBook Air running macOS 27.0. Each result below describes its own browser and build. The recordings use separate offline rendering.

| Check | Evidence |
| --- | --- |
| Production build | Biome, TypeScript, 181 Node tests, build and resource budgets. The release candidate was 16.36 MiB including models and textures, with 257 KiB of gzipped JavaScript. |
| Playwright | Five scenarios in each browser suite. The production smoke test starts the normal build. The operating check and three editor tests use a separate WebGL test build with a smaller drawing buffer, paced frames and a test interface. CI runs Chromium with software rendering. Local WebKit is a separate run. |
| Construction | [A blank board through a saved, reopened line](construction-review.md). Chrome 158 with Metal checked snapping, curves, grades, earthwork, bridges, tunnels, points, crossings, consists, imports and damaged data. |
| Interface | [WebKit 27.2 survey and Chrome round trip](workshop-review.md). The five viewport sizes produced 66 captures. Chrome edited Wintertal and tested renaming, copy, undo, redo, reload, export, driving and touch input. |
| Rendering and sound | [Lens and cab](running-review.md), [water and ice](water.md), [scenery catalogue](scenery-plates.md) and [Web Audio graph](sound-checks.md). The audio checks measure synthesized signals. They cannot assess the laptop speakers. |

![The cab and its instruments with the line in view](gallery/driver.jpg)

## Website and follow-up checks

The first [Pages run](https://github.com/christopherrbrown3/trestle-railway/actions/runs/49414194309) published `0359bf6`. All 42 files fetched over HTTPS matched the build, including the notices. Both the HTTP address and the GitHub project address redirected to the custom HTTPS domain. WebKit 27.2, Chrome 159 and a 390 pixel emulated phone each passed 15 checks against that site, including driving, photographs, making a loop, saving, reloading, exporting and changing to Wintertal.

The [portrait follow-up](workshop-review.md#first-paint-on-a-narrow-screen) tests the production build separately with a delayed or missing model sheet and delayed or missing route pictures. On the M2, local revision `7324865` passed 184 Node tests, 41 construction checks and 27 round-trip and touch checks. Chrome made three successive copies of a layout with a 120-character name while keeping the original. The build measured 16.36 MiB with 258 KiB of gzipped JavaScript.

On 15 December the team packaged `4c2bb92`, which changed only Markdown from `7324865`. Rebuilding the ZIP gave the same SHA-256. All 42 app files in the extracted copy matched the manifest and the responses from its launcher. Chromium and Playwright WebKit each passed six end-to-end scenarios. WebKit, Chrome and an emulated phone each passed 15 checks against the unmodified package.

In a separate Safari 27 tab, the packaged scripts passed 31 checks across the first navigation and a reload. The first picture appeared after 1,914 ms and reload took 1,805 ms. At 1680 × 871 and scale 1, 150 frame intervals per line averaged 59.4 fps at Lichtensee and 59.2 fps at Wintertal. The 95th percentile intervals were 21 and 22 ms respectively. The same temporary driver and local delivery method described below were used.

## Safari on the Mac

The native check used an ordinary Safari 27 tab. A loopback server added a temporary driver to the HTML and served the production scripts, CSS and models unchanged. It compared resource origins with a blank page in the same profile. The train moved and paused, the cab rendered, a new circuit survived a page reload with its train and both switches, and Wintertal ran into the night. The driver removed its test save. Both navigations finished without game errors or additional remote origins.

At 1680 × 871 CSS pixels and device scale 1 the first picture arrived after 2.02 seconds on the first navigation and 2.11 seconds on reload. These are local timings from the camera fitting pass. Each sample uses 150 animation intervals after 35 warm-up frames in a visible tab on Auto.

| Line | Mean frames per second | Median interval | 95th percentile |
| --- | ---: | ---: | ---: |
| Lichtensee | 53.6 | 17 ms | 26 ms |
| Wintertal | 59.6 | 17 ms | 20 ms |

An earlier Safari run at 1470 × 871 and scale 2 under shared load measured 26.5 and 27.3 frames per second. The screen scale and load differed. A quieter Playwright WebKit comparison at that size ran near 60 with both versions. These measurements do not demonstrate a general speedup. The [edit probe](edits.md) separately measured 21–74 ms to update trees and 273–388 ms to update a chalet.

## Repeat the checks

1. Use Node 24.13 or later, run `npm ci` and install the two browser engines as described in the [README](../README.md#develop). Run `npm audit --audit-level=high`, `npm run verify` and `npm run e2e`.
2. Serve the production build with `npm run preview -- --port 4275 --strictPort`. Run `node scripts/survey.mjs webkit release`, `node scripts/roundtrip.mjs chrome` and `node scripts/check-construction.mjs http://127.0.0.1:4275/` one at a time. Inspect the images, including the ends of scrolling strips. Stop the preview afterwards.
3. Run `node scripts/check-safari.mjs dist` and open the printed local address in Safari. Keep the tab visible through the reload. Inspect both result files and the captures in `output/native-safari/`. Close the tab when the check finishes.
4. Follow the [package and Pages procedure](package.md) from a clean, reviewed main commit. Verify the extracted files and launcher, the custom domain, HTTPS redirect, deployed file hashes and live controls. Check that the release tag names the published SHA and that `/version.json` and the menu name the same version and commit. Keep release binaries, review files and test code out of the public build.

![Building with the catalogue of actual scenery models](gallery/workbench.jpg)

## Limits of the evidence

Phone and tablet screens were emulated, including touch drags and pinch. The tests do not establish physical iPhone or iPad performance, thermal behaviour, private browsing quotas or eviction. Windows, Linux and a first launch through Finder and Gatekeeper need separate checks. Layouts are local to a browser origin. Save a file backup before deleting a layout or clearing browser data.

## Laurel Gap release checks

The Laurel Gap release is measured against Wintertal in the same run on the same machine, and the WebGL figures already recorded in the [stress test](stress-test.md) are the baseline. Every check below has to pass before the release ships. The model and layout budgets they measure against live in the [expansion plan](expansions/appalachian.md).

- Build size. The expansion targets at most 45 MiB for the full build and 415 KiB for gzipped JavaScript. `npm run build` enforces the hard caps of 46 MiB and 480 KiB respectively.
- Each model file. Every GLB stays within its budget in the expansion plan, measured by `test/rig.test.ts` and `scripts/stock-stats.mjs`.
- Layout budget. The Laurel Gap layout stays within the targets in the expansion plan, checked by `test/laurelgap.test.ts`.
- Frame rate in Safari. `scripts/check-safari.mjs` in Safari 27 on the M2, at 1680 × 871 and Auto quality, holds a median of at least 55 fps and a 95th-percentile interval of at most 25 ms in the overview and following cameras.
- Frame rate in phone emulation. `scripts/stress.mjs` in WebKit at 390 × 844, 3× and touch holds a median of at least 45 fps.
- The physical phone. The owner runs the phone check below on the owner's own phone, and it passes with no stall, crash or unreadable control.
- WebGL objects. The `scripts/stress.mjs` counters stay within Wintertal plus 12 textures, 1.3 times Wintertal buffers and Wintertal plus 8 programs, and stay flat after warm-up across 24 switches.
- Draw calls and triangles. `film.calls` and `film.triangles` at the five cameras stay within 1.3 times Wintertal at the same camera.
- JavaScript heap. The Chrome heap during the churn comes back within 10 MB of where it started.
- Soak. `scripts/stress.mjs` runs each train for 10 minutes and stays on the track, with no stall and the simulation within 1 % of wall time.

## What ran for 2.0.0

On 29 December 2026 these checks ran on the production build with Laurel Gap open, on an Apple M2 MacBook Air that other work shared. Browsers were headless Google Chrome 159 with Metal and headless Playwright WebKit 27.2.

- **Size.** 44.73 MiB and 411 KiB of gzipped JavaScript, inside the targets of 45 MiB and 415 KiB. `stock-stats` reports every model within its budget.
- **A lap.** In both browsers each train came round its own loop at full throttle, in 66 s and about 73 s, with no page errors and no request to another origin. All five cameras, night and the three routes in turn were opened afterwards.
- **Saved layouts.** Lichtensee, Wintertal and a built board were saved on the live 1.1.3 site and put into the new build. All three opened with every value the same except the position of the moving train.
- **The other layouts.** The data of Lichtensee, Wintertal and the blank board is identical to 1.1.3. Lichtensee's trackside camera stands further along the viaduct than it did.
- **Touch.** The steps of the phone check below ran at 390 × 844 and 3× with emulated touch, apart from the five minute run and the Northern on Lichtensee, which a browser test covers. They found car drawings with missing halves and 40 pixel buttons in the train editor, which are fixed.
- **Memory and drawing.** Eight switches between Wintertal and Laurel Gap in Chrome left textures, buffers and programs flat and the heap within 1.1 MB. Draw calls and triangles stayed within 1.03 times Wintertal in every view.
- **Frame rate, one miss.** Following either train and the overview ran at a median of 59.9 fps in Chrome. Following the coal train had a 95th percentile frame of 33.3 ms against the limit of 25 ms. The laptop was busy, so this needs a repeat on a quiet one.

Not tested for this build: native Safari, a physical phone, frame rate on a quiet machine and the 10 minute soak. The follow view missed its Safari limit in 2 of 5 runs when it was last measured, on 29 December ([Laurel Gap notes](laurelgap.md#how-the-land-is-dressed)).

## The owner's phone check

The producer asks the owner to run Laurel Gap on the owner's own phone and sends a private copy of the release candidate, because previews never go public. The owner reports the phone model, the operating system and the browser version, and anything that failed or felt slow.

1. Open Laurel Gap from the gallery in portrait. Note how long the first picture takes.
2. Let both trains run for five minutes. Note any stutter or stall, and whether the phone grows warm.
3. Drive the passenger train: throttle, brake, reverse, Whistle and Bell. Then switch to the coal train and sound its horn.
4. Open the cab view of the Northern and read its gauges.
5. Turn the time to night and look for the firebox glow and lamps.
6. In Build, add a Northern to a new train and check that its tender comes with it. Open the scenery tray, switch to Appalachian, and place an oak and a company house. Undo once.
7. Save, reload the page and reopen the saved layout.
8. Turn the phone to landscape and repeat step 3.
9. Open Lichtensee and run the Northern there.

Check that every button stays reachable and at least 44 pixels wide throughout.
