import { check, checkPoint, lerp, subtract } from '../rail/geometry.ts'
import {
  type Cursor,
  GAUGES,
  occupancy,
  type Point,
  RailGraph,
  type RailNode,
  type Structure,
  splitTrack,
  stepTrains,
  type Track,
} from '../rail/index.ts'
import type { Layout } from '../world/types.ts'
import { bridgeSpacing, joinCrossings, type Railway } from './rail-crossings.ts'
import { horizontal, measureRail, offset, type RailOptions, shape } from './rail-curves.ts'

export type { RailOptions } from './rail-curves.ts'

export type RailSpot =
  | { kind: 'node'; node: string; point: Point }
  | { kind: 'track'; track: string; s: number; point: Point }
  | { kind: 'free'; point: Point }

export type RailPreview = {
  points: Point[]
  length: number
  /** Steepest sampled grade in percent. */
  grade: number
  warnings: string[]
  error?: string
}

export type RailEdit = { start: string; end: string; tracks: string[]; warnings: string[] }

function point({ x, y, z }: Point): Point {
  return { x, y, z }
}

/** Rank in plan view. A node wins over its approaches, and the pointer height
 * selects which deck of an overpass to work on. */
export function snapRail(layout: Layout, p: Point, tolerance = 2, grid = 0): RailSpot {
  checkPoint(p)
  check(
    Number.isFinite(tolerance) && Number.isFinite(grid) && grid >= 0,
    'Use a valid snap distance and grid size.',
  )
  const graph = tolerance >= 0 ? new RailGraph(layout.network) : undefined
  function pick(position: Point, radius: number) {
    if (!graph) return
    let best: RailSpot | undefined
    let nearest = Infinity
    function consider(spot: RailSpot, distance: number) {
      if (distance > radius + 1e-8) return
      if (best) {
        const levels =
          Math.abs(best.point.y - spot.point.y) >= GAUGES[layout.gauge ?? 'metre'].clearHeight - 1e-6
        const height = Math.abs(position.y - spot.point.y) - Math.abs(position.y - best.point.y)
        if (levels && Math.abs(height) > 1e-6) {
          if (height > 0) return
        } else if (best.kind !== spot.kind) {
          if (best.kind === 'node') return
        } else if (distance >= nearest) return
      }
      best = spot
      nearest = distance
    }
    for (const n of layout.network.nodes) {
      consider({ kind: 'node', node: n.id, point: point(n) }, horizontal(subtract(n, position)))
    }
    for (const t of layout.network.tracks) {
      const hit = graph.nearestOnTrack(t.id, position, true)
      if (hit.distance > radius + 1e-8) continue
      const span = graph.span(t.id)
      const s = hit.cursor.s
      if (Math.min(s, span.length - s) < 0.05) {
        const a = s < span.length / 2
        consider(
          { kind: 'node', node: a ? t.a : t.b, point: point(a ? span.a : span.b) },
          hit.distance,
        )
      } else consider({ kind: 'track', track: t.id, s, point: hit.position }, hit.distance)
    }
    return best
  }
  const snapped = pick(p, tolerance)
  if (snapped) return snapped
  const free = grid
    ? { x: Math.round(p.x / grid) * grid, y: p.y, z: Math.round(p.z / grid) * grid }
    : point(p)
  return (grid && pick(free, 0)) || { kind: 'free', point: free }
}

function begin(layout: Layout): Railway {
  const { network, trains } = structuredClone({ network: layout.network, trains: layout.trains })
  stepTrains(new RailGraph(network), trains, 0)
  const ids = new Set([...network.nodes, ...network.tracks].map((n) => n.id))
  let serial = 1
  function newId(kind: 'track' | 'joint') {
    while (ids.has(`${kind}-${serial}`)) serial++
    const id = `${kind}-${serial++}`
    ids.add(id)
    return id
  }
  return { network, trains, newId, warnings: new Set(), profile: GAUGES[layout.gauge ?? 'metre'] }
}

function publish(layout: Layout, draft: Railway) {
  layout.network = draft.network
  for (const [i, train] of layout.trains.entries()) Object.assign(train, draft.trains[i])
}

function nodeOf(draft: Railway, id: string) {
  const node = draft.network.nodes.find((n) => n.id === id)
  check(node, 'That joint has changed. Pick it again.')
  return node
}

function trackOf(draft: Railway, id: string) {
  const track = draft.network.tracks.find((t) => t.id === id)
  check(track, 'That span has changed. Pick it again.')
  return track
}

function createNode(draft: Railway, p: Point): RailNode {
  checkPoint(p)
  const node = { id: draft.newId('joint'), ...point(p) }
  draft.network.nodes.push(node)
  return node
}

function resolve(draft: Railway, a: RailSpot, b: RailSpot) {
  const graph = new RailGraph(draft.network)
  const { network, trains, newId } = draft
  const anchors = [a, b].map((spot, i) => ({ spot, i }))
  const nodes: RailNode[] = []
  // Two spots may lie on the same track. Keep the lower distance valid.
  if (a.kind === 'track' && b.kind === 'track' && a.track === b.track && a.s < b.s) anchors.reverse()
  for (const { spot, i } of anchors) {
    if (spot.kind === 'node') {
      check(
        !graph.isJunction(spot.node) || graph.branches(spot.node).length,
        'Start the branch beside the diamond crossing.',
      )
      nodes[i] = nodeOf(draft, spot.node)
    } else if (spot.kind === 'track') {
      const current = graph.sample({ track: spot.track, dir: 1, s: spot.s }).position
      const delta = subtract(current, spot.point)
      check(
        horizontal(delta) < 1e-4 && Math.abs(delta.y) < 1e-4,
        'That span has changed. Pick it again.',
      )
      nodes[i] = splitTrack(network, trains, spot.track, spot.s, newId('joint'), newId('track'))
    } else {
      const existing = network.nodes.find(
        (n) => horizontal(subtract(n, spot.point)) < 1e-6 && Math.abs(n.y - spot.point.y) < 1e-6,
      )
      nodes[i] = existing ?? createNode(draft, spot.point)
    }
  }
  return nodes
}

function fitTrains(graph: RailGraph, draft: Railway) {
  try {
    stepTrains(graph, draft.trains, 0)
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    throw new RangeError('This edit would break an occupied route. Move the train clear first.')
  }
}

function finish(layout: Layout, draft: Railway, ids: string[], preview?: RailPreview) {
  const { network, warnings, profile } = draft
  const graph = new RailGraph(network)
  for (const id of ids) {
    const stats = measureRail(graph.span(id), warnings, profile)
    if (preview) Object.assign(preview, stats)
    for (const p of stats.points) {
      const gap = Math.min(layout.width / 2 - Math.abs(p.x), layout.depth / 2 - Math.abs(p.z))
      check(gap >= -1e-6, 'Keep the entire track on the board.')
      if (gap < profile.clear - 1e-6)
        warnings.add(`Close to the board edge. Allow ${profile.clear} m on each side of the track.`)
    }
  }
  fitTrains(graph, draft)
  const { aliases, parts } = joinCrossings(draft, graph, new Set(ids))
  const result = new RailGraph(network)
  network.switches = Object.fromEntries(
    network.nodes.flatMap((n) => {
      const choice = result.selected(n.id)
      return choice ? [[n.id, choice]] : []
    }),
  )
  fitTrains(result, draft)
  return {
    graph: result,
    tracks: ids.flatMap((id) => parts.get(id) ?? [id]),
    node: (id: string) => aliases.get(id) ?? id,
    warnings: [...warnings],
  }
}

function draw(
  layout: Layout,
  a: RailSpot,
  b: RailSpot,
  options: RailOptions,
  preview?: RailPreview,
): RailEdit {
  const draft = begin(layout)
  const [start, end] = resolve(draft, a, b)
  const track: Track = {
    id: draft.newId('track'),
    a: start.id,
    b: end.id,
    structure: options.structure ?? 'ground',
  }
  shape(new RailGraph(draft.network), track, start, end, options)
  draft.network.tracks.push(track)
  const { node, tracks, warnings } = finish(layout, draft, [track.id], preview)
  if (!preview) publish(layout, draft)
  return { start: node(start.id), end: node(end.id), tracks, warnings }
}

export function previewRail(
  layout: Layout,
  a: RailSpot,
  b: RailSpot,
  options: RailOptions = {},
): RailPreview {
  const preview: RailPreview = {
    points: [point(a.point), point(b.point)],
    length: 0,
    grade: 0,
    warnings: [],
  }
  try {
    preview.warnings = draw(layout, a, b, options, preview).warnings
  } catch (error) {
    if (!(error instanceof RangeError)) throw error
    preview.error = error.message
  }
  return preview
}

export function addRail(
  layout: Layout,
  a: RailSpot,
  b: RailSpot,
  options: RailOptions = {},
): RailEdit {
  return draw(layout, a, b, options)
}

function modify(layout: Layout, edit: (draft: Railway, graph: RailGraph) => string[]) {
  const draft = begin(layout)
  const old = new RailGraph(draft.network)
  const changed = edit(draft, old)
  const current = new RailGraph(draft.network)
  // An edited span keeps the same fractional locomotive position. Splits
  // during crossing insertion subsequently preserve absolute arc distances.
  for (const { cursor } of draft.trains) {
    if (changed.includes(cursor.track))
      cursor.s *= current.length(cursor.track) / old.length(cursor.track)
  }
  const { warnings } = finish(layout, draft, changed)
  publish(layout, draft)
  return warnings
}

export function moveRailNode(layout: Layout, nodeId: string, to: Point): string[] {
  checkPoint(to)
  return modify(layout, (draft) => {
    const node = nodeOf(draft, nodeId)
    const delta = subtract(to, node)
    const changed: string[] = []
    const tracks = draft.network.tracks
    for (const track of tracks) {
      if (track.a !== nodeId && track.b !== nodeId) continue
      const connected = tracks.some(
        (t) => t !== track && [t.a, t.b].some((id) => id === track.a || id === track.b),
      )
      if (!track.c1 && connected) {
        const a = nodeOf(draft, track.a),
          b = nodeOf(draft, track.b)
        track.c1 = lerp(a, b, 1 / 3)
        track.c2 = lerp(a, b, 2 / 3)
      }
      if (track.a === nodeId && track.c1) track.c1 = offset(track.c1, delta)
      if (track.b === nodeId && track.c2) track.c2 = offset(track.c2, delta)
      changed.push(track.id)
    }
    Object.assign(node, point(to))
    return changed
  })
}

export function reshapeRail(layout: Layout, trackId: string, options: RailOptions): string[] {
  return modify(layout, (draft, graph) => {
    const track = trackOf(draft, trackId)
    shape(graph, track, nodeOf(draft, track.a), nodeOf(draft, track.b), options)
    if (options.structure !== undefined) track.structure = options.structure
    return [trackId]
  })
}

export function setRailStructure(layout: Layout, trackId: string, structure: Structure): string[] {
  const draft = begin(layout)
  check(['ground', 'bridge', 'tunnel'].includes(structure), 'Choose ground, bridge or tunnel.')
  trackOf(draft, trackId).structure = structure
  if (structure === 'bridge') bridgeSpacing(draft, new RailGraph(draft.network), trackId)
  publish(layout, draft)
  return [...draft.warnings]
}

export function removeRail(layout: Layout, trackId: string): string[] {
  return modify(layout, (draft, graph) => {
    const { network, trains } = draft
    const track = trackOf(draft, trackId)
    for (const train of trains) {
      check(
        !occupancy(graph, train).some((r) => r.track === trackId),
        `Move ${train.name || 'the train'} off this span before removing it.`,
      )
    }
    network.tracks = network.tracks.filter((t) => t !== track)
    network.nodes = network.nodes.filter(
      (n) =>
        (n.id !== track.a && n.id !== track.b) ||
        network.tracks.some((t) => t.a === n.id || t.b === n.id),
    )
    return []
  })
}

export type RailTemplate = 'oval' | 'passing'

/** Dimensions are the outer centre-line extents before the +Y rotation. */
export function addRailTemplate(
  layout: Layout,
  type: RailTemplate,
  center: Point = { x: 0, y: 5.51, z: 0 },
  width?: number,
  depth?: number,
  yaw = 0,
): RailEdit & { spawn: Cursor } {
  const draft = begin(layout)
  const { network, newId } = draft
  check(type === 'oval' || type === 'passing', 'Choose an oval or a passing loop.')
  checkPoint(center)
  const passing = type === 'passing'
  const w = width ?? (passing ? 208 : 232)
  const d = depth ?? (passing ? 96 : 132)
  check([w, d, yaw].every(Number.isFinite) && w > 0 && d > 0, 'Choose a positive width and depth.')
  const cos = Math.cos(yaw),
    sin = Math.sin(yaw)
  const margin = 2 * draft.profile.clear
  const scale =
    width === undefined && depth === undefined
      ? Math.min(
          1,
          (layout.width - margin) / (w * Math.abs(cos) + d * Math.abs(sin)),
          (layout.depth - margin) / (w * Math.abs(sin) + d * Math.abs(cos)),
        )
      : 1
  const straight = Math.max(w - d, 0.4 * w) * scale
  const h = straight / 2
  const rx = (w * scale - straight) / 2,
    rz = (d * scale) / 2
  check(
    rx > 0.1 && rz > 0.1 && (!passing || (straight >= 24 && rz >= 6)),
    'Give the loop more room on the board.',
  )
  const k = (4 * (Math.SQRT2 - 1)) / 3
  const p = (x: number, z: number): Point => ({
    x: center.x + x * cos + z * sin,
    y: center.y,
    z: center.z - x * sin + z * cos,
  })
  const n = (x: number, z: number) => createNode(draft, p(x, z)).id
  const ids: string[] = []
  function rail(a: string, b: string, c1?: Point, c2?: Point) {
    const id = newId('track')
    network.tracks.push({ id, a, b, structure: 'ground', ...(c1 && c2 ? { c1, c2 } : {}) })
    ids.push(id)
    return id
  }
  const a = n(-h, rz),
    b = n(h, rz),
    right = n(h + rx, 0),
    c = n(h, -rz),
    e = n(-h, -rz),
    left = n(-h - rx, 0)
  const main = rail(a, b)
  rail(b, right, p(h + k * rx, rz), p(h + rx, k * rz))
  rail(right, c, p(h + rx, -k * rz), p(h + k * rx, -rz))
  rail(c, e)
  rail(e, left, p(-h - k * rx, -rz), p(-h - rx, -k * rz))
  rail(left, a, p(-h - rx, k * rz), p(-h - k * rx, rz))
  if (passing) {
    const run = Math.min(26, straight * 0.3)
    const level = rz - 5
    const start = n(-h + run, level),
      end = n(h - run, level)
    rail(a, start, p(-h + run * 0.4, rz), p(-h + run * 0.6, level))
    rail(start, end)
    rail(end, b, p(h - run * 0.6, level), p(h - run * 0.4, rz))
    network.switches[a] = network.switches[b] = main
  }

  const { node, tracks, warnings, graph } = finish(layout, draft, ids)
  let s = straight * 0.65
  const spawn: Cursor = { track: main, s, dir: 1 }
  for (const id of tracks) {
    const length = graph.length(id)
    if (s <= length) {
      spawn.track = id
      spawn.s = s
      break
    }
    s -= length
  }
  publish(layout, draft)
  return { start: node(a), end: node(a), tracks, warnings, spawn }
}
