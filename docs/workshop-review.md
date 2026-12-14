# Workshop interface review

Review of the production interface as a user would meet it. It covered operating, building, saving and touch, and was done on 14 December 2026 on branch `ui/finish`, which builds on `fix/save-roundtrips` (#33). It was rechecked after merging main at `1ccb503` (#35). The design brief is [PRODUCT.md](../PRODUCT.md) and [.impeccable/surfaces/index-html.md](../.impeccable/surfaces/index-html.md). Layout, colours, branding and data contracts are unchanged.

## How it was checked

- **Build.** `npm run build` output served by `vite preview` on 127.0.0.1. There are no test hooks, so state was read from exported files, browser storage and the visible interface.
- **Machine.** Apple M2 MacBook Air, 16 GB, macOS 27.0.
- **Browsers.** Headless Playwright WebKit 27.2 for layout. Headless Google Chrome 158 with Metal ANGLE for the keyboard path, round trips and touch. No software WebGL was used.
- **Viewports.** 1366 × 850, 390 × 844, 844 × 390, iPad 820 × 1180 and 1180 × 820. Phones and iPads are **emulated** (viewport, scale and touch). No physical device or native Safari was used.
- **Survey.** Each viewport was captured in 14 states: first view, menu, Picture settings, camera, cab, trains, time, layouts, save, Build, scenery, trains tool, help and keyboard focus. Every visible control was measured for hit size, overlap with other controls and casings, clipping and truncation. Captures were inspected by eye.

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

The keyboard path in Chrome stops at all 26 controls in a logical order, each with a visible focus ring. None of them are off screen. WebKit on macOS skips buttons on Tab unless Option+Tab or Full Keyboard Access is on. That is platform behaviour, not a defect.

## Round trips and play on the production build

All 25 checks in the round-trip flow (`output/ui/roundtrip/log.txt`) pass:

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

- On 844 × 390 the controller covers the lower half of the cab gauges, and on 1366 × 850 it trims their lower edge. Fixing this means changing the cab camera's framing, which is renderer work outside this change. Hide controls (H) shows the whole panel.
- On the narrowest phones, the utilities (36 × 44), pause (41 × 41), pedals (42 × 42), Build tools (40 × 44) and Build history (38 × 44) stay slightly under 44 px wide. At 390 px there is no width to spare without changing the layout.
- On a short landscape phone, long popovers scroll instead of covering the controls. The menu shows four of five rows before it scrolls.
- Seen in Build, but outside this change: from the top-down view, Wintertal's frozen lakes read as flat tan patches.
- Nothing here was tested on a physical phone, a physical iPad or native Safari.

## Rerunning

Both scripts are kept in ignored `output/ui/` with every capture, report and exported file.

1. Run `npm run build`.
2. Run `npx vite preview --host 127.0.0.1 --port 4286 --strictPort`.
3. Run `node output/ui/survey.mjs webkit <label>` (or `chrome <label> desktop`).
4. Run `node output/ui/roundtrip.mjs`.
