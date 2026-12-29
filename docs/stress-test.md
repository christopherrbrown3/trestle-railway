# Release stress test

This is the cross-browser stress test for [#10](https://github.com/christopherrbrown3/trestle-railway/issues/10), which blocks the private release in #11. It was run on 16 December 2026 against the live site, https://trestle.christopherbrown.ai, which served main at `72e8a98` (PR #64). Its `index-BERppxSk.js` matched a local build of that commit byte for byte, with a SHA-256 beginning `430f0da373513a0e`. It also retests four playtest reports that nobody could reproduce: #41, #42, #57 and #61.

The repository is public, so this record is text only. Every capture, log and report file is kept under the ignored `output/stress/` folder of the workspace that ran the test, and the producer holds them privately.

## Summary

- No crash, data loss, broken workflow or unreadable interface was found in any browser.
- None of #41, #42, #57 or #61 reproduced in real Safari, real Chrome, Playwright WebKit or Playwright Chromium, either at 540 × 1096 portrait or at desktop size.
- Trains ran for 10 minutes on each starting layout in Chrome, WebKit and real Safari without stalling, slowing or leaving the track.
- A saved layout stayed byte-for-byte identical through a page reload and through switching layouts and back.
- Live WebGL objects stopped growing once each layout and camera had been visited once, then stayed flat through 24 layout switches. The JavaScript heap rose and fell with garbage collection and showed no upward trend.
- No frame of the previous layout appeared after a layout switch.
- Two minor defects are fixed in the same pull request. One was a missing gap in the Controls list. The other was the livery swatches in high contrast mode.

## Machine and browsers

All runs used one Apple M2 MacBook Air with 16 GB of memory, running macOS 27.0 (26A428). The display was 1920 × 1080 at scale 1. Playwright was 1.66.0.

| Browser | Version | How it ran | WebGL renderer |
| --- | --- | --- | --- |
| Safari | 27.0 | Real, ordinary tab in the owner's profile, operated by hand through accessibility and `scripts/check-safari.mjs` | Apple GPU (Safari masks the device name) |
| Google Chrome | 159.0.8154.107 | Real, through Playwright, headless and headed, with `--use-angle=metal` | ANGLE Metal Renderer: Apple M2 |
| Playwright Chromium | 160.0.8195.19 | Headless, with `--use-angle=metal` | ANGLE Metal Renderer: Apple M2 |
| Playwright WebKit | 27.2 | Headless | Apple GPU |

Headless Playwright Chromium falls back to SwiftShader by default. At 1920 × 1080 that drew at 0.2 frames per second, which isn't usable for this scene, so every Chromium result here uses Metal.

## Unavailable devices

No physical phone or tablet was tested. Nothing here is a result for a real iPhone, iPad or Android device. Touch results come from emulation (`hasTouch`, with phone and tablet profiles) in Playwright WebKit and Chromium only. Windows and Linux weren't tested either.

## What ran

`scripts/stress.mjs` is new in this pull request. It drives any build through its visible interface, plus a wrapper that counts live WebGL buffers, textures, programs and other objects. Each run has these phases.

- **Load.** Time from navigation until the railway is ready and the loading sheet has gone. It also records the renderer and samples frame rate, heap and WebGL objects.
- **Retest.** The four playtest reports, described below.
- **Operate.** Pause and resume. Throttle by keyboard. Brake until the train stops, then reverse, forward and drive again. Horn turning sound on, then sound off. Time of day at night and back. Cameras 1 to 5 by key, each giving a different camera. C cycling from the last camera to the first. A switch changing route, and the controls hiding.
- **Build.** A blank board and the passing loop preset. A tree placed with undo available. The loop's own train. Run with the throttle open.
- **Library.** Wintertal and Lichtensee each opened from the gallery with a running train.
- **Save.** The open layout changed and saved under a new name. Its stored text was compared after a reload and again after switching to Wintertal and back. The saved card had to show a picture.
- **Stale frame.** Eight layout switches. Each one compared the frames after the dialog closed with the settled old and new layouts. Chromium-based browsers used the DevTools screencast, which catches every painted frame. WebKit used back-to-back captures, roughly every 100 ms.
- **Churn.** A warm-up round, then 24 layout switches (8 on phone and tablet) with all five cameras visited each time. Frame rate, heap and live WebGL objects were sampled every fourth switch.
- **Run.** Against the browser-test build (`vite --mode e2e`, which exposes the railway). Each starting layout ran for 10 minutes. Every 15 s the run checked that each train's cursor was on a track of the network, that the driven train was moving, and how far the simulation clock had advanced against wall time.

Every run also failed on any page error and on any request to another origin. Neither occurred.

### Live site, Playwright browsers

These runs were made one at a time on a quiet machine, apart from the first pass noted below. "Checks" counts the passes in the final run for each row.

| Browser | Viewport | Load | Frame rate, median (lowest sample) | Checks | Notes |
| --- | --- | ---: | --- | --- | --- |
| Chrome 159 | 1920 × 1080 | 4.2 s | 60 (37) | 33 of 34 | The failure was a screencast timing artefact in the stale-frame judge, since corrected. The rerun passed. |
| Chrome 159 | 540 × 1096, touch, 2× | 6.4 s | 58 (29) | 33 of 33 | |
| Chrome 159 | 390 × 844, touch, 3× | 5.2 s | 44 (42) | 33 of 33 | |
| Chrome 159 | 820 × 1180, touch, 2× | 5.9 s | 34 (27) | 33 of 34 | First pass, shared GPU. Its stale-frame failure was the same screencast artefact. A quiet rerun with the corrected judge passed. |
| Chromium 160 | 1920 × 1080 | 4.7 s | 35 (29) | 33 of 33 | First pass, shared GPU |
| Chromium 160 | 540 × 1096, touch, 2× | 5.4 s | 60 (60) | 34 of 34 | |
| Chromium 160 | 390 × 844, touch, 3× | 5.4 s | 60 (60) | 34 of 34 | |
| Chromium 160 | 820 × 1180, touch, 2× | 5.7 s | 33 (22) | 33 of 33 | First pass, shared GPU |
| WebKit 27.2 | 1920 × 1080 | 6.5 s | 59 (38) | 33 of 33 | |
| WebKit 27.2 | 540 × 1096, touch, 2× | 5.4 s | 60 (60) | 33 of 33 | |
| WebKit 27.2 | 390 × 844, touch, 3× | 6.1 s | 55 (45) | 33 of 33 | First pass, shared GPU |
| WebKit 27.2 | 820 × 1180, touch, 2× | 6.9 s | 48 (30) | 33 of 33 | First pass, shared GPU |

The first pass ran the twelve rows back to back while two 10-minute soak runs and the real Safari check were also using the GPU. Rows marked "first pass" kept those numbers, so their frame rates are lower than the quiet reruns. That pass's other failures came from the harness and were fixed before the reruns:
- On narrow screens, Hide controls is in the menu rather than the top bar.
- The horn check read the sound button before the audio device had started.
- The first stale-frame judge counted frames from before the dialog closed.

Two cold first loads took 23 s: Chrome at 1920 × 1080 during the shared first pass, and headed Chrome at 540 × 1096 while a soak run was going. In quiet runs the same browsers loaded in 4.2–6.4 s. Every run starts from an empty profile, so these are always cold loads over the network.

### Real Safari 27.0

- **Scripted check.** `scripts/check-safari.mjs dist` served the local production build of `72e8a98`, which is byte-identical to the live site. A temporary driver was added to the HTML, and the build ran in an ordinary Safari tab at 1680 × 871 and scale 1. All 31 checks passed across the first navigation and a reload. They cover driving, pause, the cab, the route pictures, building a passing loop with scenery, saving, reloading with the train and both switches restored, Wintertal and night. The run added no remote origins and no errors.
  - Lichtensee ran at 59.6 fps (p95 21 ms) and Wintertal at 60.1 fps (p95 20 ms).
  - The first picture arrived after 4.6 s, and after 3.9 s on reload.
  - An earlier pass while the Playwright runs were sharing the GPU measured 26 and 32 fps, with 7.8 s to the first picture.
- **Live site by hand.**
  - The four retests ran in the full Safari window, 1920 × 961 CSS pixels.
  - Portrait used a loopback page that frames the live site at 540 × 1096, drawn at 0.78 scale so it fits the screen. Safari can't resize its window from a script without changing settings.
- **Ten-minute runs on the live site.** The speed readout was read through accessibility every 30 seconds.
  - Lichtensee read 20 km/h at all 20 readings.
  - Wintertal read 18 km/h at all 19 readings.
  - Neither run showed the reconnecting or lost-connection message.
- **Photograph.** A stray key press during manual testing saved a photograph from Safari (the P key), which confirms that photographs save. The file was moved into `output/stress/safari/`.
- **Extensions.** The Safari profile had extensions installed, including uBlock Origin Lite and Userscripts. They didn't change anything visible in Trestle and added no requests from the page.

### Movement over 10 minutes

| Browser and build | Layout | Speed | Simulation against wall time | Result |
| --- | --- | --- | --- | --- |
| Chrome 159, browser-test build | Lichtensee | 20 km/h throughout | 0.998 | On track, no stall |
| Chrome 159, browser-test build | Wintertal | 18 km/h throughout, siding train fixed at 27.00 m | 0.996 | On track, no stall, parked train didn't creep |
| WebKit 27.2, browser-test build, quiet, Follow camera | Lichtensee | 60 fps at every 2-minute sample | 0.999 | On track, no stall |
| WebKit 27.2, browser-test build, quiet, Follow camera | Wintertal | 60–61 fps at every 2-minute sample | 1.001 | On track, no stall |
| Safari 27.0, live | Lichtensee and Wintertal | 20 and 18 km/h | Not measurable | No stall, no context loss |

An earlier WebKit soak, which shared the GPU and changed camera at each sample, fell to 11 fps and a simulation ratio of 0.926 on Lichtensee. The quiet rerun on one camera held 60 fps and 0.999, so that dip came from load on the machine rather than from the game. The browser-test build draws at Economy quality, so its frame rates don't describe Auto. They only show that the simulation keeps pace.

### Memory and WebGL objects

The counts are the same in every browser and viewport. Loading Lichtensee gives 36 textures, 518 buffers and 37 programs. Visiting every camera and Wintertal once raises that to 40 textures, 598 buffers and 38 programs. After 24 further switches with every camera visited, back on Lichtensee, it is 40, 582 and 38. The buffer count dips because the second layout's last geometry is released. Wintertal itself holds 44 textures and 807–812 buffers while it is open. In Chrome the JavaScript heap ranged from 14 to 135 MB during switching and returned to 14 MB at the end. In Chromium it ended at 13 MB. WebKit gives no heap figure. Its process memory is listed in each run's report, but processes from runs that overlapped were summed together, so those totals aren't comparable. No browser lost its graphics context during any run.

## Save integrity

In Chrome, Chromium and WebKit, at every viewport:
- a changed layout was saved under a new name;
- its stored text was identical after a reload, and again after opening Wintertal and returning to it;
- it reopened with its train running;
- its card in the library showed a picture rather than a blank or black frame.

Real Safari's scripted check covered the same ground: it saved a new loop, reloaded the page, restored the train and both switches, then removed its test layout.

## Retests

| Report | Verdict | Where it was tried | Evidence |
| --- | --- | --- | --- |
| #41 Gallery thumbnails black on first paint | Not reproduced | Safari 27.0 (Apple GPU) at 1920 × 961 and in the 540 × 1096 frame. Headed Chrome 159 (Metal, M2) at 540 × 1096 and 1920 × 1080. Headless Chrome, Chromium 160 and WebKit 27.2 at all four sizes. | Each starting card measured from its first painted frame, with mean luminance 74.7–78 of 255 and at most 2 % near-black pixels, unchanged 1.5 s later. Saved cards measured 95. |
| #42 New train dialog washed out | Not reproduced | The same browsers and sizes | The dialog background was solid `rgb(17, 34, 30)` at full opacity. The lowest text contrast was 10.35 : 1, and the dialog fit the screen without clipping. Safari showed a dark, readable dialog on its first frame and when settled. |
| #57 Controls help washed out | Not reproduced | The same browsers and sizes | Same background and contrast as #42. The dialog rises over 0.18 s, and its first frame is part-way through that fade by design. |
| #61 Graphics connection lost after camera switching | Not reproduced | Safari 27.0 at both sizes, with 80 key-driven switches each. Chrome, Chromium and WebKit at all sizes, with 101 switches each (96 by key, 5 by menu). The churn phase adds 120 to 145 more per run. | No `webglcontextlost` event, no reconnecting or lost-connection message, and the expected camera active at the end. |

Two variants were also tried at 540 × 1096 in Chrome, in case either explains the pale or black panels in the reports: forced dark mode (`WebContentsForceDark`) and forced colours. Neither produced a washed-out dialog or black cards. Forced colours did show the swatch problem fixed below.

## Stale frame after a layout switch

This was added at the producer's request after a capture from another workspace appeared to show the previous layout briefly. It was not reproduced. In Chrome 159 and Chromium 160 the screencast recorded 59–100 frames in the 1.5 s after each dialog closed, over eight switches per run at 1920 × 1080, 540 × 1096, 390 × 844 and 820 × 1180. WebKit 27.2 was checked with captures at 1920 × 1080 and 540 × 1096.
- The last frame before the close shows the dialog over the old layout. That is expected, because the dialog stays up while the new layout loads.
- The first frame after the close shows the new layout.
- In real Chrome a repeat of the last dialog frame sometimes arrived up to 31 ms after the close was detected, because screencast frames are stamped when they arrive. These were identical copies of a frame with the dialog open, not railway frames. The judge now ignores such repeats.

`Railway.replace` draws the new layout before the dialog closes, which explains the result. Real Safari wasn't checked frame by frame.

## Touch detection

The About dialog's "Touch" line comes from `navigator.maxTouchPoints`.
- Real Safari on this Mac reports 0, a fine pointer and no touch events, so "Touch: no" is correct for a laptop with a trackpad.
- Playwright Chromium with `hasTouch` reports 1 touch point and a coarse pointer.
- Playwright WebKit with `hasTouch` reports 0 touch points while also reporting a coarse pointer and touch events. That is a quirk of Playwright's emulation on macOS, not a defect in Trestle.

## Defects

| Defect | Severity | Status |
| --- | --- | --- |
| In the Controls dialog, "Two fingers or Shift + drag" ran into "Pan in overview or close-up" with no gap at desktop width | Cosmetic | Fixed. The key and meaning columns now have a 12 px gap. |
| Under forced colours (Windows High Contrast), the livery swatches became empty circles, and the chosen locomotive and livery had no highlight | Minor, accessibility | Fixed. The swatches keep their own colours, and the choices are outlined in the system highlight colour. |
| A cold load sometimes took about 23 s while the GPU was heavily shared | Observation | Not reproduced on a quiet machine, where loads took 3.4–8.0 s. No change made. |
| Playwright WebKit reports no touch points with `hasTouch` | Test tool quirk | No change needed. |

No crash, data loss, broken workflow or unreadable interface was found, so nothing more serious was fixed.

## Browser test suite

On this branch, `npm run verify` passed: Biome, TypeScript, 214 Node tests, the build and the budgets. `npm run e2e` passed 40 of 42 scenarios. Neither failure involves this pull request's changes.
- **WebKit, `e2e/version.spec.ts`, phone held upright.** The test expects "Touch: yes", but Playwright WebKit reports no touch points (see Touch detection). It fails the same way on main. CI runs only the Chromium project, so CI doesn't see it. The test, not the app, needs adjusting for WebKit.
- **Chromium, `e2e/scene.spec.ts`, a device that cannot play sound.** The notice stayed visible past its 8 s wait during the full local run, which was sharing the machine. Run on its own, the test passed twice in a row. It is timing-sensitive under load.

## Incomplete evidence

- No physical iPhone, iPad or Android device, Windows or Linux.
- Real Safari had no frame-by-frame stale-frame check, no WebGL object counts and no heap figures. Its 10-minute runs read only the speed readout and the connection message through accessibility.
- Safari's portrait checks used a 540 × 1096 frame drawn at 0.78 scale on a scale-1 display, not a resized window. Its desktop checks used a 1920 × 961 window rather than 1920 × 1080.
- The live-site runs tested `72e8a98`. This branch is rebased on main `adaac34`, which adds #68, #73 and #74. Those changes weren't soaked for 10 minutes or tested in real Safari. The harness was rerun against a local production build of this branch, which is `adaac34` plus the two fixes below, and every check passed in all three runs:
  - Chromium 160 at 1920 × 1080: 34 of 34 checks, loaded in 2.8 s.
  - WebKit 27.2 at 540 × 1096: 33 of 33 checks, loaded in 3.6 s.
  - Chrome 159 at 390 × 844: 34 of 34 checks, loaded in 3.6 s.
- The playtester's own device and renderer for #41, #42, #57 and #61 are still unknown. If those reports return, the browser version, the renderer and whether a desktop-width window shows the same fault would settle them.

## Laurel Gap, early measurement

This is the Q1 preparation pass against section 5.2 of [the Appalachian plan](expansions/appalachian.md), made on 22 and 23 December 2026. It compares Laurel Gap with Wintertal in the same run on the same Apple M2 MacBook Air (16 GB, macOS 27.0). Browsers were Safari 27.0, Google Chrome 159.0.8154.113 (headless, Metal) and Playwright WebKit 27.2 (headless). No game code was changed, and it isn't the release measurement: main was still moving.

The machine was shared with other work, and its load average ran from about 3 to 180. Counts of objects, draw calls and bytes hold up under that. Frame rates don't, so read them with the loads given.

Production builds refuse an unready layout, so these runs used `vite build --mode q1`, which keeps the player's own quality, or `--mode e2e`. They opened Laurel Gap by importing its layout file.

| Check | Limit | Measured | Result |
| --- | --- | --- | --- |
| Build size | 44 MiB and 390 KiB of gzipped JavaScript | 39.29 MiB and 385 KiB | Pass, with 5 KiB of JavaScript to spare |
| Each GLB | the table in 2.7 | The model tests pass and `stock-stats` reports every file within its caps | Pass |
| Layout budget | 3.5: 20 station equivalents, 12 vehicles, 5,000 weighted metres, 4,000 pieces | 5.24, 12, 4,200 and 3,235 | Pass |
| Safari, following camera | median 55 fps, p95 25 ms | Passenger train met it in 2 of 5 passes, as did Wintertal. Coal train in 3 of 5 | Pass, noisy |
| Safari, overview | median 55 fps, p95 25 ms | Both trains met it in pass 5, at 58.8 fps and p95 21–22 ms. Passes 1–4, under heavier load, missed | Pass, noisy |
| Phone emulation | median 45 fps | 17 of 20 readings over two runs at 55.6–58.8 fps. The three misses, 31–42 fps, were all on the coal train, at different cameras, and each camera read 58.8 in the other run | Pass, noisy |
| Physical phone | the checklist in 5.4 | Not run. It is the owner's check | Open |
| WebGL textures | 58 (Wintertal 46 + 12) | 71 | **Fail** |
| WebGL buffers | 1,077 (1.3 × 829) | 1,573 | **Fail** |
| WebGL programs | 52 (Wintertal 44 + 8) | 55 | **Fail** |
| Objects after warm-up | flat across 24 switches | No change across 24 switches | Pass |
| Draw calls | 1.3 × Wintertal | Paused: 0.68–1.27 ×. Running: passenger cab 2.14 ×, trackside 2.02 ×, coal cab 1.35 × | **Fail** |
| Triangles | 1.3 × Wintertal | Passenger trackside, running, 1.34 ×. All others 0.84–1.24 × | **Fail**, narrowly |
| JavaScript heap | within 10 MB of the start | 14.6 to 15.8 MB over 6 switches, 14.5 to 16.7 MB over 24 | Pass |
| Soak | 10 minutes for each train | Both on the track with no stall, simulation 0.998 of wall time | Pass |

The build size, draw calls, triangles and object counts are from main at `52ea8c2`, which includes the trackside pieces of #128, in Chrome at 1680 × 871 and scale 2, on Auto quality. The 24-switch results are from main at `4e42a16`, the two phone runs from `4e42a16` and `52ea8c2`, and the soak from `467e69b`. The phone run on `52ea8c2` failed the same three object counts, at 71, 1,210 and 55, and the passenger cab and trackside draw calls, at 1.99 and 1.65 ×. The run on `52ea8c2` also saw no change in the counts over 6 switches.

### Frame rate in real Safari

`scripts/check-safari.mjs` ran in a real Safari window at 1680 × 871 on Auto quality. Each cell is the median of three 5-second windows, as median fps and p95 in milliseconds. Safari times frames to the millisecond, so a 60 Hz median reads 58.8 or 62.5.

| Pass | Load average | Wintertal follow | Wintertal overview | Passenger follow | Passenger overview | Coal follow | Coal overview |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | about 17 | 52.6 / 26 | 47.6 / 38 | 52.6 / 25 | 47.6 / 39 | 58.8 / 23 | 50.0 / 46 |
| 2 | 9–52 | 58.8 / 18 | 47.6 / 49 | 58.8 / 19 | 41.7 / 44 | 58.8 / 23 | 62.5 / 29 |
| 3 | 4–66 | 27.8 / 75 | 58.8 / 24 | 58.8 / 46 | 58.8 / 32 | 58.8 / 21 | 32.3 / 62 |
| 4 | 5–62 | 58.8 / 24 | 58.8 / 22 | 58.8 / 19 | 58.8 / 34 | 58.8 / 29 | 26.3 / 87 |
| 5 | 10–49 | 50.0 / 30 | 58.8 / 20 | 52.6 / 22 | 58.8 / 21 | 43.5 / 52 | 58.8 / 22 |

Wintertal is measured first in each pass and the load usually rose during a pass, so Laurel Gap, and the coal train most of all, had the worse conditions. Wintertal missed the same limits under load too. The release measurement should repeat this on a quiet machine. Pass 1 used the Laurel Gap branch just before it merged, pass 2 main at `467e69b`, passes 3 and 4 `4e42a16`, and pass 5 `52ea8c2`.

Auto quality lowered the canvas under load, to as little as 1092 × 566, so a low reading is low even after that.

### After sharing draws, buffers and maps

The object counts, draw calls and triangles that failed above were measured again on 23 December 2026, after the American stock was merged to [one draw a finish](stock.md#detail-levels) and repeated maps were shared. Same machine, headless Chrome 159.0.8154.113 on Metal, 1680 × 871 at scale 2, Auto quality, `--phases q1`. Every row is from one run.

| Check | Limit | Before | Now | Result |
| --- | --- | ---: | ---: | --- |
| WebGL textures | 58 (recorded Wintertal 46 + 12) | 71 | 58 | Pass, with none to spare |
| WebGL buffers | 1,077 (1.3 × 829) | 1,573 | 645 settled, 725 at most | Pass |
| WebGL programs | 52 (recorded Wintertal 44 + 8) | 55 | 51 | Pass |
| Draw calls, passenger cab, running | 1.3 × Wintertal | 2.14 × | 1.26 × | Pass |
| Draw calls, passenger trackside, running | 1.3 × Wintertal | 2.02 × | 0.97 × | Pass |
| Draw calls, coal cab, running | 1.3 × Wintertal | 1.35 × | 0.77 × | Pass |
| Triangles, passenger trackside, running | 1.3 × Wintertal | 1.34 × | 1.16 × | Pass |

No other view passed 1.0 × the calls or 1.15 × the triangles. The running figures depend on where the train is when they are taken. An earlier run the same day read the passenger cab at 206 calls against 159, just inside the limit.

The script still reports the texture row as a failure, against 56. It adds 12 to the Wintertal of the same run, and the sharing also took Wintertal from 46 to 44. The plan names the recorded figures as the baseline, so 58 is the limit used here.

Objects stayed flat across 24 switches, and the heap ended at 16.9 MB from 14.6 MB. The phone profile in Playwright WebKit 27.2, which is emulation and not a phone, passed every row: 56 textures, 597 buffers and 51 programs, at most 1.25 × on calls and triangles, and medians of 52.6 to 58.8 fps against 45.

The program count was taken by day. A night view added more, up to 55 after a tour of every view, and how many depends on the order in which layouts and views are seen. On 29 December 2026 three kinds of leftover were removed: the print by day once the lamps are lit, the shadow programs of bridges with two sides or without normals, and four that three.js made for the first picture before it had counted the lights. In Chrome, three tours of Lichtensee, Wintertal and Laurel Gap in different orders, by day, by night and with either train, then read at most 48 in the first daylight and 50 at any time. Wintertal itself fell to between 38 and 43, so the script's own limit of eight above it is now stricter than the recorded 52.

Laptop frame rates were not settled by this run. Load averages were 30 to 165, all medians in the follow and overview views read 59.9 fps, and their p95 read 33 to 50 ms against the limit of 25. Wintertal's overview also read a p95 of 50 ms in an earlier run that day. They need a quiet machine.

### Failures, likely causes and owner files

This list is from the first measurement. The object counts, draw calls and triangles in it have since been brought within their limits, as above.

Live WebGL objects were counted by vehicle on Fine quality, on `c2312ef`. The trackside pieces then added 69 buffers, 3 textures and 1 program to Laurel Gap on Auto.

| Layout | Buffers | Textures | Programs |
| --- | ---: | ---: | ---: |
| Laurel Gap without trains | 500 | 49 | 45 |
| Plus the Northern and tender | 1,198 | 53 | 52 |
| Plus a day coach as well | 1,313 | 57 | 55 |
| Without trains, plus the wide-cab diesel alone | 745 | 54 | 52 |

- **Buffers.** The scenery is within the limit and the American stock takes it over. The Northern and tender add about 700, the wide-cab about 245, a coach about 115. Each vehicle's middle and full levels hold separate geometry, and each attribute of each mesh is its own buffer. Owners: `tools/stock/northern.py` and its level and running-gear modules, `src/stock/levels.ts`, `src/stock/index.ts`. Keeping only the levels in view resident, or merging meshes, would help most. Neither was tried, so neither saving is known. Packing attributes together alone would save too little.
- **Textures.** Thirteen need to go. The scenery alone uses 49, more than all of Wintertal with its trains. The Northern and tender carry an identical Tinplate image, and the day coach and observation car carry identical Tinplate, Lining and Relief images, each loaded once per file. Loading each only once would save about four. The other nine need the wide-cab and hopper to reuse shared maps, or fewer scenery and trackside maps. Owners: `src/stock/index.ts`, `tools/stock/pack.mjs`, `tools/stock/{daycoach,observation,widecab,hopper}.py`, `tools/scenery/trackside/`.
- **Programs.** Three need to go. The Northern with its tender, and the wide-cab, each add seven programs to the scenery's 45, some of them the same ones. Owners: `src/stock/finish.ts`, `src/stock/index.ts`, `src/stock/cab.ts`.
- **Draw calls.** Only the running passenger cab and trackside views fail by much. The likely cause is mesh count: a Northern, tender and three cars are more than 100 meshes, drawn again for shadows. The laptop allowance in `src/stock/levels.ts` lets the stock alone use 400 calls, while a whole Wintertal frame takes 159–418. Owners: `src/stock/levels.ts`, `tools/stock/*.py`. These samples depend on where the train is when they are taken: the passenger trackside view read 1.14 × the triangles on `c2312ef`. It fails by the same likely cause, the stock drawn at full detail close by and again for shadows. One Fine-quality run also read the coal trackside view at 1.79 × the calls and 1.84 × the triangles, which later runs didn't repeat (1.07–1.23 ×).

### Seen while measuring

These aren't 5.2 rows.
- In some Safari captures of the passenger train's following view, maple canopy hid most of the train. The Chrome captures on `c2312ef` showed the train clearly, so it depends on where the train is (`src/view/cameras.ts`, `src/view/sight.ts`, `src/world/laurelgap.ts`).
- On `c2312ef`, the Northern's cab view showed large gauge faces with needles but no numbers or marks (`tools/stock/northern_cab.py`, `src/stock/cab.ts`). #127 has since redrawn the middle-level dials, which wasn't checked here.

## Repeat the test

1. Run `npm run build`, and `npx vite build --mode e2e --outDir output/e2e-stress` for the movement runs. Serve each with `npx vite preview --host 127.0.0.1 --outDir <folder> --port <port> --strictPort`.
2. Run `node scripts/stress.mjs <chromium|chrome|webkit> <desktop|laptop|tablet|phone|tall>` against the live site, or pass `--url` for a local build. Run one browser at a time if the frame rates matter.
3. For movement, run `node scripts/stress.mjs webkit desktop --url <browser-test build> --phases load,run --minutes 10 --camera 1`.
4. For Safari, run `node scripts/check-safari.mjs dist` and open the printed address in a visible Safari tab.
5. For an unready layout, build with `npx vite build --mode q1 --outDir output/q1-build` and serve it. Compare it with Wintertal by running `node scripts/stress.mjs chrome laptop --url <that build> --phases q1`, and `node scripts/stress.mjs webkit phone` with the same options. Run its movement soak with `--phases load,run --layouts laurelgap --laurelgap --quality auto` on the browser-test build. For Safari, pass that build folder to `scripts/check-safari.mjs`.
