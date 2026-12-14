# Trestle 1.0 release checks

The production game runs at [trestle.christopherbrown.ai](https://trestle.christopherbrown.ai/). The [private release](https://github.com/christopherrbrown3/trestle-railway/releases/tag/v1.0.0) identifies the source revision and carries the offline package and the [44 second film](showcase.md). The [guide](guide.md) explains how to drive and build.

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
4. Follow the [package and Pages procedure](package.md) from a clean, reviewed main commit. Verify the extracted files and launcher, the custom domain, HTTPS redirect, deployed file hashes and live controls. Keep release binaries, review files and test code out of the public build.

![Building with the catalogue of actual scenery models](gallery/workbench.jpg)

## Limits of the evidence

Phone and tablet screens were emulated, including touch drags and pinch. The tests do not establish physical iPhone or iPad performance, thermal behaviour, private browsing quotas or eviction. Windows, Linux and a first launch through Finder and Gatekeeper need separate checks. Layouts are local to a browser origin. Save a file backup before deleting a layout or clearing browser data.
