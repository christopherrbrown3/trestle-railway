# Workshop interface review

Review of the production interface as a user would meet it. It covered operating, building, saving and touch, and was done on 14 December 2026 on branch `ui/finish`, which builds on `fix/save-roundtrips` (#33). It was rechecked after merging main at `1ccb503` (#35). The design brief is [PRODUCT.md](../PRODUCT.md) and [.impeccable/surfaces/index-html.md](../.impeccable/surfaces/index-html.md). Layout, colours, branding and data contracts are unchanged.

## How it was checked

This section describes the original run on 14 December 2026. That run used the earlier probe scripts and served the build on port 4286. Their captures and logs are under the ignored `output/ui/` of the workspace that ran them. The maintained versions are now [`scripts/survey.mjs`](../scripts/survey.mjs) and [`scripts/roundtrip.mjs`](../scripts/roundtrip.mjs) (see [Rerunning](#rerunning)).

- **Build.** `npm run build` output served by `vite preview` on 127.0.0.1. There are no test hooks, so state was read from exported files, browser storage and the visible interface.
- **Machine.** Apple M2 MacBook Air, 16 GB, macOS 27.0.
- **Browsers.** Headless Playwright WebKit 27.2 for layout. Headless Google Chrome 158 with Metal ANGLE for the keyboard path, round trips and touch. No software WebGL was used.
- **Viewports.** 1366 × 850, 390 × 844, 844 × 390, iPad 820 × 1180 and 1180 × 820. Phones and iPads are **emulated** (viewport, scale and touch). No physical device or native Safari was used.
- **Survey.** Each viewport was captured in 13 states covering the first view, menu, Picture settings, camera, cab, trains, time, layouts, save, Build, scenery, trains tool and help. A fourteenth capture on desktop shows keyboard focus. Every visible control was measured for hit size, overlap with other controls and casings, clipping and truncation. Captures were inspected by eye.

## Findings and fixes

| Finding | Seen in | Fix |
| --- | --- | --- |
| Dialogs rendered browser-default charcoal `rgb(30,30,30)` instead of the spruce casing | Every dialog, every viewport | `Panels.open` replaced the dialog's whole class list and removed `casing`. It now toggles only `wide`. |
| The Light slider in Picture settings had no value, only "Day to night" | Picture settings | Shows Daylight, Golden hour or Night, the same words as the time control. The slider gets a matching `aria-valuetext`. |
| Quality notes didn't mention water | Picture settings | Fine and Studio say water reflects the railway where supported. Auto and Economy say they use simpler water. This copy depends on the renderer change on `view/outcrops` (2ca75ca). |
| Popovers from the bottom corners covered the top strip, and the menu covered the controller | 844 × 390 | A popover stays between the strips when that leaves at least 180 px to scroll, and otherwise keeps its previous reach. Tested in `test/interface.test.ts`. |
| The Build scenery tray ran underneath the view-turn buttons | 844 × 390 | On short landscape screens the view buttons sit under the top strip, as on phones, and the tray drops its hint line. |
| Touch targets of 31–43 px: utilities, reverser (35 × 36), dialog buttons, quality choices, sliders, Build history and tools, tray chips | Phones and iPads | On coarse pointers these are at least 44 px high. The reverser and utilities are 44 × 44 where width allows. The phone controller keeps its two rows, made taller (44 and 42 px). |
| A mouse wheel couldn't scroll the scenery shelf, so Bench to Delivery van were out of reach without a trackpad | Build at 1366 × 850 | The wheel scrolls a sideways strip in the tray. |

The original survey sent 26 Tab presses. Chrome reached 16 distinct controls, left the desk and started the same circuit again. Plain Tab in Playwright WebKit on this Mac left focus on the page body.

On 15 December the desktop survey checked the extracted `4c2bb92` package at 1366 × 850. Chrome 159 with Tab and Playwright WebKit 27.2 with Option–Tab both reached all 16 controls, from Layouts to Trains and switches, then returned in reverse order with Shift. Each stop had a visible outline and fit inside the window. The survey now counts enabled controls on the desk, records the key used and fails on a repeated, skipped, offscreen or unoutlined stop. This check covers keyboard traversal of the operating desk. It does not assess a screen reader.

## Round trips and play on the production build

All 25 checks in the original round-trip run passed (its `output/ui/roundtrip/log.txt`):

- **Blank board.** A circuit, a train and a pine. Saved, then saved as a copy. Undo and redo keep the copy's name, and the save sheet after undo offers "Round trip copy" (`save-after-undo.png`). The shelf keeps both layouts.
- **Reload.** After a reload, the reopened copy matches what was saved.
- **Modified Wintertal.**
  - The mouse wheel reached the end of the shelf.
  - A larch and a lamp were placed at the crosshair, going from 1,949 to 1,951 pieces, and a terrain stroke was added.
  - Saved as "Wintertal modified" and exported as `Wintertal modified.json`.
  - After a reload, the reopened layout matches the export except for the moving train, and the stored record matches it exactly.
  - Driven in Follow at 46 km/h and in the driver's cab at 53 km/h, then braked with B.
- **Touch on a 390 × 844 phone.** Taps go through Playwright's touchscreen. Drags and pinches go through Chrome's touch input (`Input.dispatchTouchEvent`). Tests:
  - A tap chooses Economy.
  - A finger drag on the throttle lever moved it from 26% to 88%.
  - A one-finger drag turned the camera, and a pinch changed the lens.
  - Hidden controls returned after a tap on the scene.
- **Errors.** No page errors.

## Known limitations

- **Fixed in 025e3cb.** In the original run, on 844 × 390 the controller covered the lower half of the cab gauges, and on 1366 × 850 it trimmed their lower edge. The desk now measures the controller's bottom clearance as it resizes, rotates or hides. The cab camera widens its lens and tilts down to fit the windscreen that is still visible above it. `test/camera.test.ts` covers this.
- On the narrowest phones, the utilities (36 × 44), pause (41 × 41), pedals (42 × 42), Build tools (40 × 44) and Build history (38 × 44) stay slightly under 44 px wide. At 390 px there is no width to spare without changing the layout.
- On a short landscape phone, long popovers scroll instead of covering the controls. The menu shows four of five rows before it scrolls.
- **Fixed in 48a12b1.** In the original run, Wintertal's frozen lakes read as flat tan patches from the top-down Build view. The ice is now lit blue by the sky, with drifted snow over its shallows. The water probe in `scripts/check-water.mjs` checks both frozen basins.
- Nothing here was tested on a physical phone, a physical iPad or native Safari.

## Release check

The [scenery plates](scenery-plates.md) let all 17 models fit on one row at 1366 pixels. The check measures each button against the shelf edges. It then narrows the window to 920 pixels and scrolls to the last model with a real mouse wheel event. On phones and tablets the clipped portion of this strip is intentional. Swiping reveals the rest. For release results see [Release checks](release-checks.md).

## First paint on a narrow screen

The [portrait report](https://github.com/christopherrbrown3/trestle-railway/issues/41) described black cards and a dark panel with working but invisible buttons. At 540 × 960 with emulated touch, holding the two photographs and the model sheet on `0359bf6` reproduced two empty route frames and missing model art. The blank board, Track controls and model names remained visible. We could not reproduce an entirely black panel.

The gallery now draws each route from its preset and keeps the drawing until its photograph decodes. The gallery rises at full opacity. Each model has an inline symbol until the sheet is ready. A missing sheet leaves the symbols in place and opening Scenery again retries the request. The edge fades sit outside the scrolling strip, so no CSS mask applies to the controls. The ink switches at the same time as the brass selection.

The production check samples screenshot pixels above the titles and within the model buttons. It counts sharp edges inside each plate so the soft gradient on an empty button cannot pass. WebKit 27.2 and Chrome 159 on the M2 passed both delayed and missing image runs. Both browsers showed drawings on entry, then photographs on success and drawings on failure. The test also selects a curve and a larch, checks each end of the strip and opens Wintertal. These checks cover the reproduced loading gap. They cannot establish the cause of the intermittent black Track panel on the reporting device.

In a separate comparison, native Safari 27 opened the two extracted builds inside a 540 × 960 frame on a temporary loopback test page. The game files matched their respective package manifests. With the three pictures held back, `0359bf6` showed the same two dark frames and empty model plates. On `4c2bb92` the drawings and symbols remained visible while waiting and after HTTP 404 responses. A successful load replaced the artwork without losing the selected larch. Both end buttons and both direction keys worked. This was desktop Safari with a narrow frame. No physical iPhone or iPad was used.

A further 32 captures per engine in Chrome 159 and Playwright WebKit 27.2 alternated Track and Scenery at 540 × 960, 390 × 844 and 844 × 390 with emulated touch. The first half held back the artwork and the second half allowed it to load. All 64 captures contained visible tray controls. Each sampled first scenery button had at least 145 sharp edges above its caption.

Run `node scripts/check-first-paint.mjs webkit http://127.0.0.1:4275/ slow` with the production preview below. Repeat with `missing` and with `chrome`. Inspect the captures and pixel measurements in `output/first-paint/`. The separate Playwright spec checks the retry after a failed request.

## Rerunning

The scripts in `scripts/` run against any static production build. They read state only through the interface, exported files and browser storage, as the original run did. Use them from the repository root after `npm ci`.

1. Run `npm run build`.
2. Run `npx vite preview --host 127.0.0.1 --port 4275 --strictPort`. Any static server for `dist/` works too.
3. Run `node scripts/survey.mjs [webkit|chrome|chromium] [label] [viewport ...]`.
   - The browser is `webkit` by default.
   - The label is `run` by default. It names the output folder.
   - Viewports: `desktop`, `phone`, `phone-land`, `ipad` and `ipad-land`. All five run by default.
   - Example: `node scripts/survey.mjs chrome after desktop`.
   - Results go to `output/ui/<label>/`: one capture per state and `report.json`.
4. Run `node scripts/roundtrip.mjs [chrome|chromium]`.
   - The browser is `chrome` by default.
   - Results go to `output/ui/roundtrip/`: captures, every exported layout and `log.txt`.
   - Running it again overwrites that folder's files.

The browsers:

- `chrome` is the installed Google Chrome. On macOS it uses Metal ANGLE, as the original run did.
- `chromium` and `webkit` are Playwright's own builds. Install them with `npx playwright install chromium webkit`.

The touch checks in the round trip use Chrome DevTools touch events, so that script runs only in Chromium-based browsers.

Set `TRESTLE_URL` to check another address, for example `TRESTLE_URL=http://127.0.0.1:4286/ node scripts/roundtrip.mjs`.

Both scripts exit with code 2 for a bad argument, an unreachable address or a browser that won't start. They exit with code 1 when a check or viewport fails. Each records its browser version, platform and address with its results.
