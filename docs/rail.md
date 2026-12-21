# Running and editing a line

The rail engine uses prototype metres and seconds. Coordinates describe the running surface midway between the rail heads. +Y is up. The locomotive nose points along local +X, with +Z to its right. All exports come from [src/rail/index.ts](../src/rail/index.ts). The engine operates on plain data and has no rendering or network dependency.

## A frame

```ts
import { RailGraph, stepTrains, trainPoses } from './rail/index.ts'

const graph = new RailGraph(layout.network)
stepTrains(graph, layout.trains, 0) // Validate initial fit and capture the occupied route.

// On each simulation tick
stepTrains(graph, layout.trains, elapsedSeconds)
const poses = layout.trains.map(train => trainPoses(graph, train))
```

Pass the whole fleet together. The step updates each train's cursor, signed speed and route in place. A paused tab should resume with a fresh timestamp. Steps up to one hour are divided into intervals of at most 1/60 s. Supply a fixed tick for repeatable playback.

The cursor sits at the locomotive centre. Its `s` always measures from the track's `a` end. Its `dir` is +1 when the nose points towards `b`, −1 otherwise. The separate `direction` control sets forward or reverse. Signed speed stays positive towards the nose, even on a track laid backwards. A direction change brakes to zero before pulling away. Throttle sets a fraction of the slowest vehicle's top speed. The brake overrides throttle. The controller in `src/view/operating.ts` also closes the throttle whenever the brake is applied or released, so a release alone never drives a train away, even one saved braked at an open throttle. Traction adds 1.25 m/s², reducing throttle sheds 1 m/s² and braking sheds 2.2 m/s².

Poses follow vehicle order. `front` and `rear` each carry a position and unit tangent at a bogie pivot. The body position is their midpoint and its tangent follows their chord. The solver adjusts arc spacing symmetrically to fit the rigid wheelbase. Lay continuous curves with enough room for the stock. On an impossibly tight bend the solver bounds pivot travel to the vehicle length. Couplers use nominal distances along the track. There is no slack, suspension or grade-dependent traction model.

A vehicle's `offset` in `STOCK` puts its pivot midpoint, the model origin, that far ahead of its length centre, so its couplers stay at the ends of its length. The Northern's origin sits 0.26 m behind its centre, midway between its first and last driving axles. `trucks` holds one sample for each extra truck in `STOCK`, in the same order, and is empty for other vehicles. Each sample is the point on the rails where the truck's pin on the body centre line projects, with the track's tangent there. On a curve the pilot and trailing trucks therefore swing out from under the frame.

## Track and points

- Compile a new graph after changing geometry. The graph reads the live `network.switches` record. A blank network is valid.
- `graph.length(id)` includes vertical travel. Cubics use two absolute control points. A small table of integrated speeds brackets a local solve for the Bézier parameter. `graph.sample(cursor)` gives a position and a unit tangent facing the nose.
- `graph.offset(cursor, metres)` walks in either direction using live points and stops at an open end. Use `trainPoses` to locate vehicles on their saved route.
- `graph.nearest(point, horizontal)` returns a hit with `cursor`, `position`, `tangent` and `distance`, or undefined for a blank network. Hits face forward from `a`. Pass true for plan-view snapping, which measures distance in XZ and still returns the rail height. Use `graph.nearestOnTrack(id, point, horizontal)` when the intended span is known.

A junction needs a shared node ID. An overpass uses distinct nodes. For an at-grade diamond, give the four arms a single node. The engine pairs opposing tangents when both through pairs subtend more than 120°. A train crossing the diamond locks it against traffic on the other line. Geometric intersections alone create neither connections nor occupancy conflicts.

At a turnout, the common leg most nearly opposes the diverging legs. `graph.branches(nodeId)` lists outgoing choices in order of alignment. Ties keep track order. `graph.selected(nodeId)` defaults to the first choice. An arrival from either branch trails onto the common leg. `setSwitch(graph, trains, nodeId, trackId)` changes the selection and returns true when the branch is valid and the node is clear. `switchLocked(graph, trains, nodeId)` includes the 3 m approach on either side of a junction.

## Placement, reservations and saving

Use `canPlaceTrain(graph, candidate, otherTrains)` before accepting an edit. Allow half the locomotive length in front and the remaining consist length behind. `occupancy(graph, train)` gives occupied intervals in tail-to-nose order. Each interval's `from` and `to` are ascending distances from that track's `a` end.

Trains reserve occupied track and braking room. Competing requests use stable ID order. A leading coupler stops at a buffer or 1 m short of another consist on the same span. An edit inside the stopping distance can force an immediate stop. Reservations apply to track intervals and nodes. The editor must still check structure clearance and avoid placing adjacent lines too close together.

Save the network and trains together as JSON, including each optional `route`. It contains track IDs nearest first in `behind` and `ahead`, covering the vehicles and front overhang. The graph follows those IDs until the train clears them. This preserves a trailing move through points after a save or a reversal. Beyond the consist, the current switch settings apply. Clear the route when deliberately relocating a train. Older saves without it resolve from live points on the first step.

## Splitting a span

```ts
const joint = splitTrack(network, trains, hit.cursor.track, hit.cursor.s, nodeId, newTrackId)
const updated = new RailGraph(network)
```

The original ID stays on the portion from `a` to the new node. The remaining portion takes the new ID. De Casteljau subdivision preserves the cubic and grade. The edit rebases cursors, occupied routes and the selection at `b` before replacing the network's arrays. Use the returned node when attaching a new branch. Split a one-node closed cubic before attaching points.

Invalid geometry, cursors and controls raise `RangeError`. Use unique, nonempty IDs within each collection, finite coordinates within ±1,000,000 m, spans of at least 5 cm and at most 32 incident ends per node. A failed split leaves the supplied world unchanged.

Run `node --test 'test/rail*.test.ts'` for geometry, edits, saves, dispatch and full Lichtensee circuits over both station roads in both directions.
