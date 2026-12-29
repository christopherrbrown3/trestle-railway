# Layout library and editing history

`src/library/` saves, reopens, imports and exports layouts and keeps bounded undo and redo. It holds no UI and makes no network calls. Everything stays in the browser.

```ts
import { encodeLayout, formatFor, History, parseLayout, Shelf } from './library/index.ts'

parseLayout(json: string): Layout          // strict import, throws LayoutError
encodeLayout(layout: Layout): string       // compact export, throws LayoutError if unreadable
formatFor(layout: Layout): 1 | 2            // the lowest format that holds the layout
assertRenderBudget(layout: Layout): void   // check an edit before applying it, throws LayoutError

const history = new History({ limit?: 100, maxChars?: 32 * 2 ** 20 })
history.push(previous)                     // before each edit, clears redo
history.undo(current) / history.redo(current) // a fresh Layout, or undefined
history.canUndo / history.canRedo / history.clear()

const shelf = new Shelf(storage?)          // defaults to window.localStorage on first use
shelf.list()                               // [{ id, name, updated, damaged? }], newest first
shelf.save(layout, id?)                    // create, or replace that ID; returns the ID
shelf.open(id)                             // validated Layout, throws ShelfError
shelf.remove(id)                           // no-op if already gone
```

Every thrown message is written for people and names the field, for example `layout.trains[0].speed must be a number from -22 to 22, not 99.` The UI can show `error.message` directly. `LayoutError.path` locates the field.

## Format

A file is the `Layout` object from `src/world/types.ts` as JSON, with `version: 1` or `version: 2`. There is no wrapper, so an exported file is also a valid import. Contracts are unchanged: prototype metres, +Y up, rail graph and trains as in `src/rail/types.ts`. A file from a newer format is refused with a message naming its version.

Format 2 carries the Appalachian expansion ([the plan](expansions/appalachian.md)). It adds `land: "appalachian"`, the optional `gauge` (`"metre"` or `"standard"`; absent means metre), the optional `style` on a bridge track (`"arch"`, `"steel"` or `"timber"`; absent means arch), the seven new vehicle ids and the fifteen new scenery kinds. `encodeLayout` stamps the lowest format that holds the layout: a layout that uses nothing new is written as format 1, byte for byte as Trestle 1.0.0 to 1.1.2 wrote it, so those versions still open it. The frozen `FORMAT_1` vocabulary in `src/library/layout.ts` lists the lands, vehicles, kinds and structures 1.1.2 knows and is never edited; `formatFor(layout)` answers the same question an encoder asks. A format 1 file that uses anything from format 2 is refused, naming the field, for example `layout.trains[0].vehicles[0] "northern" needs format 2.`

Production builds offer only the ids a registry row marks `ready` and refuse layouts that use the rest, naming them: `layout.trains[0].vehicles[0] "northern" is not available in this version of Trestle.` The one rule lives in `preview` in `src/preview.ts`. Dev builds, `vite --mode e2e` builds and Node tests show everything, so an expansion can be tested before it opens. Every id of the Appalachian expansion is ready since 2.0.0.

`parseLayout` never edits a layout. It rejects instead of repairing, trimming, clamping or dropping anything. It returns a fresh copy containing only known fields, keeping optional `c1`/`c2`, `style`, `route`, `target` and `lanes` only where present. A moving train keeps its speed, cursor and saved route under the consist, so it continues identically after reopening.

## Validation

Validation runs on import, before every save and on every open. It checks shape first, then the render budget, and only then builds track geometry and places trains.

- **Shape.** Every object has exactly its known fields, so a misspelling is reported, not ignored. Text must be non-blank, without control characters, IDs up to 128 and names up to 120 characters. Numbers must be finite.
- **Size and depth.** At most 8 MB of text and 8 levels of nesting, checked before `JSON.parse`. Counts: 4,000 nodes and tracks, 64 trains of 40 vehicles, 20,000 pieces, 10,000 brush strokes, 500 lanes and 20,000 lane points. Brushes and lanes together may touch about 60 million one metre grid cells.
- **Bounds.** Width and depth are whole metres from 16 to 1,024. Nodes, pieces, strokes and lane points lie on the board. Curve control points may lie up to half a board beyond each edge. Heights run from −200 to 1,000 m. Piece scale is 0.05 to 8, lift ±100 m, yaw ±1,000 rad.
- **Geometry.** Every track is built as a `Span`, so short or invalid tracks are named. The whole network then builds a `RailGraph`, catching unsplit loops and overcrowded nodes. A switch must name an existing node and a track at that node. A `style` appears only on a bridge track. Duplicate node, track, train and piece IDs are refused, and `__proto__` cannot become a prototype.
- **Trains.** Vehicles must be in `STOCK` and offered by this build, the first must be a locomotive and each tender must run directly behind its engine, because the rail contract places a train by the centre of its leading locomotive. The refusal names the vehicle and lists the locomotives this build offers. No rule checks a vehicle's gauge or overhang against the layout: any train runs on any layout, and overhang on tight curves is accepted. Speed is within the fastest vehicle limit, throttle 0 to 1, colour `#rrggbb`. Each consist must fit on the actual track along its saved route and may not overlap another train.

The shipped Lichtensee, including the roughly 2,000 plants from `plantValley`, encodes to 300 kB in 8 ms and parses in 4 ms on Node 26 on an Apple M2 laptop. A synthetic 20,000 piece board is 3 MB and parses in 26 ms.

## Render budget

`assertRenderBudget(layout)` bounds the geometry a board can generate. `parseLayout` and `encodeLayout` apply the same limits, with one allowance described below. It runs on plain data, allocates one node index and stops at the first entry over a limit, naming it. The planted Lichtensee checks in 0.3 ms and 20,000 trees in 1.5 ms on Node 26.12 on an Apple M2.

| Budget (`RENDER_BUDGET`) | Limit | Lichtensee |
| --- | --- | --- |
| Buildings and props, in station equivalents | 80 | about 7 |
| Vehicles across all trains | 64 | 4 |
| Track in weighted metres | 8,000 | 1,725 (1,092 m actual) |

- **Buildings.** `PIECE_COST` weights come from the vertices the village generator emits for one of each kind. A station is about 54,000 vertices and counts 1. A church or inn counts 0.55, a chalet 0.32, a shed 0.145, the van 0.12, a traveller 0.035, a lamp or platform 0.02, and a bench, luggage or fence 0.011. The Appalachian rows are vertex counts measured on the real models. The water tank, signal, mail cart and crossing sign count their middle and far levels together. Trees, shrubs and boulders are instanced and count only toward the 20,000 piece limit. So a board holds 80 stations, about 250 chalets or about 7,200 fences, while 20,000 stations stop at the 81st.
- **Weights that grow.** A new model can weigh more than the one it replaces, and a board filled under the old weight must still open. `SAVED_COST` keeps the lowest weight each kind has had, and reading and writing files use it. The editor calls `assertAdditions` on every edit, so adding a building or prop is held to today's weights. Moving or removing pieces on a board already past them always works.
- **Vehicles.** 64 across all trains, with at most 40 in one consist.
- **Track.** `STRUCTURE_COST` charges ground track 1× and tunnels 2× for lining and portals. `BRIDGE_COST` charges 4× for a stone arch or steel trestle and 6× for timber. An omitted style means stone arch. Length is estimated without building a span as the mean of chord and control polygon, within 3.4% of the exact length on every Lichtensee curve. A looping curve is charged for its full length. Two 1,000 m arch or steel bridges use the entire track budget.

On the same straight 210 m standard-gauge crossing 25 m above level ground, the arch generates 49,752 vertices (236.91/m) and steel generates 45,240 (215.43/m). This counts every instance and all close-up fittings, excluding the track common to both. Scaling the arch weight by that ratio gives 3.64, rounded up to 4. The distant steel silhouette keeps 20,800 vertices. Below 8 m, deck girders rest on concrete piers.

The timber trestle's deck is laid out in code (75.70/m), and the rest of it is Blender parts at three levels of detail ([kit.ts](../src/view/bridges/kit.ts)). Seen from afar, the crossing draws 178.70, 209.61, 287.97 and 314.03 vertices a metre at 8, 12, 18 and 25 m. The parts within 65 m of the camera add 43,384 to 75,988 more, however long the bridge is. Spread over the 1,333 m that a board can hold, that makes 345 a metre at 18 m. Scaling the arch weight by that ratio gives 5.82, rounded up to 6. At 25 m it is 6.24, a twentieth over the weight at most. Bents stand 4.6 m apart and stack in two tiers above 12 m.

The weights are measured judgements. Change them together with the tests in `test/library-budget.test.ts`.

## Saving

Each layout is one storage key, `trestle.layout.<id>`, holding a one line header (`format`, `version`, `id`, `name`, `updated` and `size`, the layout's length in characters) followed by the layout JSON. The record header is a format of its own, `format: "trestle-shelf"` with `version: 1`, and does not change with the layout format; format 2 layouts are stored under the same header. Records saved before `size` was added omit it and still open. One save is one `setItem`, so a full quota or other failure leaves the previous copy and every other layout untouched. The message says whether anything was kept. After writing, the shelf reads the key back to confirm it. Listing parses only the header line and compares `size` with the stored length, so a large shelf stays quick. A record without `size` has its body parsed once per session, and the result is remembered until the record changes. Keys outside the prefix are ignored.

A record with an unreadable header, or whose header ID does not match its key, is listed as `Damaged layout` with `damaged: true`. A record whose body is shorter or longer than its `size`, or does not parse, keeps its name and is also listed with `damaged: true`. So is any record that failed to open earlier in the session, for example because its railway fails validation. The gallery shows these as "Cannot be opened" with the remove button still available. Opening one throws a `ShelfError` with a plain sentence for players. The parser or validator detail is attached as its `cause`. Nothing is repaired or removed automatically, and saving over a damaged record replaces it. File imports are checked separately and report the validation detail with the file name.

IDs are `crypto.randomUUID()` when available. A caller-supplied ID may use letters, digits, `-` and `_`, up to 64 characters.

## History

Each entry is a private JSON string of the whole layout, so changing a layout after `push`, or changing what `undo` and `redo` return, never alters history. Each call returns a new object. By default it keeps 100 undo steps and 32 million characters across both stacks, about 100 snapshots of the planted Lichtensee. It forgets the oldest undo steps first, then the furthest redo, and always keeps the newest entry. A new `push` clears redo. Entries use JSON, so `undefined` fields vanish as they would on save.

## Limitations

- Tests use an in-memory `Storage` with a character quota. Real Safari quota, private browsing and storage eviction are not yet tested in a browser.
- Two tabs saving the same ID replace each other; the last save wins.
- Untrusted text fields are returned as text. The UI must render names with `textContent`, not HTML.
- A saved route may include harmless extra tracks beyond the consist, as the rail module accepts.
- Bounds are judgement calls several times the current scene. Raise them in `LIMITS` together with a test if the editor needs more.
