# Construction review

This review builds a railway through the production interface: creating and snapping track, a curve, a grade, a bridge, a tunnel, a junction and both kinds of crossing, then undo, redo and reopening. It also covers what happens to damaged saves and bad imports. It ran on 14 December 2026 on `qa/construct`, which builds on `view/outcrops` at `e128112` (main after #33–#36 plus the rendering work in #37).

## How it was checked

- `npm run build`, served by `vite preview` on 127.0.0.1:4286. Production has no test hooks, so every result comes from exported layout files, browser storage or the visible interface.
- Headless Google Chrome 158 with ANGLE Metal on an Apple M2 MacBook Air (16 GB, macOS 27.0). The script refuses to run on a software renderer.
- A clean browser profile at 1366 × 850, with mouse drags, taps and keyboard shortcuts on the real canvas and buttons.
- `node scripts/check-construction.mjs` repeats the whole run and writes captures, exported files and `log.txt` to ignored `output/construct/`.

## Results

All 32 checks pass, with no page errors.

| Area | What was done in the interface | Evidence |
| --- | --- | --- |
| Blank board | Opens in Build with the track tool and no track | Export |
| Terrain | Raise and Lower brushes made a hill and a hollow. The Flatten label reads 5 m on the plain, 13 m on the hill and 0.6 m in the hollow | Export, label |
| Straight and snapping | A drag laid 76 m of track with both ends on the half-metre grid. A tap 6 px off the end joint attached to it, with no stray joint | Export |
| Curve | Tapped the end joint, then the far end, with Curve on. The curve shares the joint | Export |
| Grade | Height +3 m gave a climb of 3.00 m over 63 m. The live label read 4.8 % | Export, label |
| Bridge | Continues level from the top of the grade across the hollow | Export, `bridge-*.png`, `train-on-bridge.png` |
| Tunnel | Laid through the hill. A train set down inside shows the bore and portal from the cab | Export, `tunnel-*.png`, `cab-in-tunnel.png` |
| Junction | A drag from the middle of a line split it and set the points. Change route switched them | Export |
| Level crossing | A line across the straight made a four-way diamond | Export |
| Refused crossing | A line 2 m above the straight was refused with "Match the rail heights at the crossing or allow 5.6 m of headroom". Nothing changed | Label, export |
| Overpass | A bridge 7 m up crossed the curve without joining it | Export |
| Undo and redo | 23 undos returned to the blank board. 23 redos rebuilt the network, terrain and scenery exactly | Exports |
| Save and reopen | Saved as "Construction check", reloaded and reopened. It matches what was built exactly | Export |
| Running | Trains set down by tapping the reopened straight, bridge and tunnel. The first runs across the diamond | `reopened-running.png` |
| Damaged saves (#8) | With an unreadable save and a half-written one present, the app starts normally. The unreadable save is listed as "Damaged layout · Cannot be opened" and can't be opened. Opening the half-written one explains the problem and keeps the current layout. Both can be removed, and the good save is kept | `damaged-*.png`, storage |
| Bad imports (#8) | Each file was refused with its name and a reason, and the open layout and saves were untouched: plain text, `{}`, a track pointing at a missing joint, and a 17 MB file. A valid file imports and isn't saved until asked | `import-refused.png`, storage |

## Findings

None of these block anything, and none were changed here.

- **Tunnel cover.** Where the ground is too low, the cover over a tunnel is a straight, flat-topped ridge with steep shale sides (`tunnel-clean.png`). It covers a small hill that was sculpted for it rather than blending into it, so a tunnel on gentle ground reads as a box. The editor gives no hint that the ground is too low. This is renderer and terrain work (`src/world/field.ts`, `src/view/engineering.ts`).
- **Half-written saves look openable (#8).** A save whose header is intact but whose body is cut short shows the warning art in the gallery, but its card still says "Saved just now" and it can still be clicked. It is only reported as damaged when opened. The unreadable save next to it says "Cannot be opened" immediately.
- **Damaged-save message (#8).** The text passes on the browser's JSON error, for example "Expected ':' after property name in JSON at position 2430 (line 1 column 2431)". It also calls a browser save a "layout file". A plain sentence would read better for players.
- **Terrain relief.** From the default Build view, an 8 m hill is hard to see on the plain meadow. The Flatten label is the only height readout.

## Limits

- Chrome with Metal, headless, on one Mac. No WebKit or Safari, no touch input and no physical devices in this pass.
- Damaged saves were made by writing browser storage directly, because the interface can't produce them.
- Trains were set down on the bridge and in the tunnel, but not driven through them. The line ends at buffers.
