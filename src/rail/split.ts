import { check, lerp } from './geometry.ts'
import { RailGraph } from './graph.ts'
import { runFor, type Section, snapshot } from './route.ts'
import type { Network, RailNode, Train } from './types.ts'

/** Split in place. Validate the replacement graph and rebase every occupied
 * passage before changing the caller's data. Recompile after a successful edit.
 */
export function splitTrack(
  network: Network,
  trains: readonly Train[],
  trackId: string,
  s: number,
  nodeId: string,
  newTrackId: string,
): RailNode {
  const graph = new RailGraph(network)
  const span = graph.span(trackId)
  check(s >= 0.05 && span.length - s >= 0.05, 'Split too close to an endpoint')
  const t = span.parameter(s)
  const { track, a, b } = span
  const left = { ...track, b: nodeId }
  const right = { ...track, a: nodeId, id: newTrackId }
  let point = lerp(a, b, t)
  if (track.c1 && track.c2) {
    // De Casteljau gives the exact original curve on each side of the join.
    left.c1 = lerp(a, track.c1, t)
    const middle = lerp(track.c1, track.c2, t)
    right.c2 = lerp(track.c2, b, t)
    left.c2 = lerp(left.c1, middle, t)
    right.c1 = lerp(middle, right.c2, t)
    point = lerp(left.c2, right.c1, t)
  }
  const node: RailNode = { id: nodeId, ...point }
  const switches =
    network.switches[track.b] === trackId
      ? { ...network.switches, [track.b]: newTrackId }
      : network.switches
  const tracks = network.tracks.flatMap((edge) => (edge === track ? [left, right] : [edge]))
  const nodes = [...network.nodes, node]
  const edited = new RailGraph({ nodes, tracks, switches })
  function rebase(section: Section): Section[] {
    if (section.track !== trackId) return [section]
    if (section.dir === 1) {
      const cut = section.start + s
      return [
        { ...section, end: cut },
        { ...section, start: cut, track: newTrackId },
      ]
    }
    const cut = section.end - s
    return [
      { ...section, end: cut, track: newTrackId },
      { ...section, start: cut },
    ]
  }
  const updates = trains.map((train) => {
    const run = runFor(graph, train)
    run.sections = run.sections.flatMap(rebase)
    const update = snapshot(run, 0)
    runFor(edited, { ...train, ...update })
    return update
  })
  Object.assign(network, { nodes, tracks, switches })
  for (const [i, train] of trains.entries()) Object.assign(train, updates[i])
  return node
}
