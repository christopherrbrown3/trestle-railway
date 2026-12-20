# Building track

[Rail tools](../src/build/rail-tools.ts) operate on a Layout in prototype metres. Each edit works on a copy of the railway. A successful edit replaces `layout.network` and updates the existing train objects. Rebuild the [RailGraph](rail.md) and visual geometry after committing. An invalid edit raises a readable `RangeError` and leaves the supplied world untouched. The caller owns undo history.

## Drawing a span

```ts
const start = snapRail(layout, from, 2, 0.5)
const end = snapRail(layout, to, 2, 0.5)
const options = { curve: true, structure: 'bridge' } as const
const preview = previewRail(layout, start, end, options)
if (!preview.error) {
  const edit = addRail(layout, start, end, options)
  // edit.start and edit.end are joint IDs. edit.tracks follows the drawn line.
}
```

- `snapRail(layout, point, tolerance = 2, grid = 0)` selects a nearby node or a distance along a span. It tests the XZ plane and uses pointer height to distinguish stacked decks. A negative tolerance bypasses snapping. Grid spacing applies to free XZ positions only. Each spot has a `point` and a `kind` of `node`, `track` or `free`. Snapped points inherit the running height. Free points take the supplied absolute Y.
- `previewRail` provides the sampled `points`, arc `length`, steepest sampled absolute `grade` in percent, `warnings` and optional `error`. Preview and commit use the same validation. A stale midspan gesture should be picked again.
- Omit options for straight track on the ground. Set `curve: true` to follow adjacent tangents where possible. With neither tangent available, the default bow is one sixth of the horizontal chord. An explicit `bow` specifies signed metres at the midpoint. Positive bows lie to the right, towards +Z along +X. An absolute `through` point takes precedence over bow and includes height. Either argument requests a curve. The `structure` may be ground, bridge or tunnel. Structure alone does not change rail height.

The tool splits occupied routes at new joints. At intersections within 2.5 cm of the same height, both lines share a node. At least 5.6 m of vertical separation preserves independent routes. Intermediate heights and overlapping rails are rejected.

You can still lay track when a warning appears. On metre gauge the tool warns below a 16 m curve radius, 4.4 m between track centres or 2.2 m to the board edge. On standard gauge those thresholds are 45 m, 5 m and 2.6 m. Two nearby bridge tracks need 8 m between centres on either gauge to keep their structures apart. Grades over 8% also produce a warning. Check scenery clearance separately.

## Instant circuits

`addRailTemplate(layout, kind, center?, width?, depth?, yaw?)` adds an oval or a circuit with a passing road. The default centre is (0, 5.51, 0), 0.51 m above the blank board. The `oval` is 232 × 132 m and `passing` is 208 × 96 m. With both dimensions omitted, the footprint scales down on smaller boards. Width and depth measure the centre line before rotation. Yaw is radians around +Y.

```ts
const { spawn } = addRailTemplate(layout, 'passing')
const train = { ...stock, cursor: spawn, route: undefined }
const graph = new RailGraph(layout.network)
if (canPlaceTrain(graph, train, layout.trains)) {
  layout.trains.push(train)
  stepTrains(graph, layout.trains, 0)
}
```

The template returns the new tracks and a spawn cursor 65% along the foreground straight, facing +X before rotation. It leaves train creation to the caller. For a custom route, allow half the locomotive in front of the cursor and the remaining consist length behind it. Use `canPlaceTrain` to check available space and other traffic.

## Editing existing track

- `moveRailNode(layout, nodeId, point)` moves the joint in all three dimensions and carries attached handles with it. Connected straights gain handles to preserve tangent continuity.
- `reshapeRail(layout, trackId, options)` accepts the drawing options. An empty options object straightens a span. A locomotive on a resized span keeps its fractional position.
- `setRailStructure(layout, trackId, structure)` changes just the structure choice.
- `removeRail(layout, trackId)` removes unused endpoints and refreshes turnout choices. Occupied spans are protected.

These four edits return an array of warning strings. Exercise them with `node --test test/build-rail.test.ts`.
