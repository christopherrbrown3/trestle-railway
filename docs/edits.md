# Rendering an edit

A draft can finish loading after another layout has already won. Until the candidate is ready, the live table keeps its light, contact shadows, track, scenery, train models and picking surface. At commit, unchanged groups move to the new root. The previous table retires after the first draw so the renderer can keep shared shader programs. A failed load or a superseded candidate releases only its own objects.

The renderer compares inputs at the granularity of the work.

- Uncut elevations depend on the size and landscape. Grading also depends on the alignment, terrain strokes, lanes and levelled sites. Plants and rolling stock can change without grading the terrain again.
- A terrain stroke in hand is not an edit yet. `Field.trial()` works out the ground it would leave, and `mould()` in `src/view/landscape.ts` moves only the points under the brush on the live mesh. Letting go commits the stroke and makes the field again. Esc or a second finger settles the ground back.
- A matching grade keeps the terrain mesh, structures and verge grass resident. Contact shadows are independent of the grade. The renderer applies the new shadow field to the retained ambient shading at commit.
- Track geometry depends on the alignment and the presence of overhead wires. Signal aspects respond independently to point settings and route occupancy.
- Unchanged village blocks share immutable buffers between overlapping loads. Material settings are local. Reference counts free the last copy of the geometry and its image maps.

## Repeatable probe

From the repository root run `node scripts/profile-edits.mjs webkit` or `node scripts/profile-edits.mjs chrome` with Playwright WebKit or an installed Chrome. The script serves the development renderer temporarily on loopback. It forces one failed rolling-stock request, checks the original surface is still pickable, places six trees and two houses, cycles Wintertal, a blank board and Lichtensee three times, then overlaps three replacement requests. It compares the geometry, texture and program counts after warmup and checks only the most recent request wins.

These are elapsed renderer calls from the 1270 × 768 probe on a shared M2 MacBook Air. The interval starts with a prepared draft, ends after draw submission and excludes input processing, validation, browser paint and GPU completion. Timing varies with system load. It is diagnostic and carries no CI threshold.

| Run | Pine, six edits | Chalet, two edits |
| --- | --- | --- |
| Playwright WebKit 27.2 | 22–74 ms | 367–388 ms |
| Google Chrome 158 | 21–59 ms | 273–280 ms |

The original full reconstruction took roughly 665 ms for a tree in an earlier Chrome probe. It also accumulated an extra texture per edit. On both engines, all eight edits in the new probe held at 113 geometries, 36 textures and 34 programs. The last two cycles matched on each board. Stable object counts do not measure total driver memory.
