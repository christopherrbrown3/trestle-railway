import { check, lerp, type Span, subtract } from '../rail/geometry.ts'
import {
  type GaugeProfile,
  type Network,
  type Point,
  type RailGraph,
  splitTrack,
  type Train,
} from '../rail/index.ts'
import { type Cubic, cross, cubic, evaluate, horizontal, offset } from './rail-curves.ts'

const BRIDGE_CENTRES = 8
const AT_GRADE = 0.025
const EPS = 1e-6

type Piece = { a: Point; b: Point; lo: number; hi: number }
type Road = { span: Span; curve: Cubic; pieces: Piece[] }
type Joint = { point: Point; nodes: Set<string>; cuts: Map<string, number> }
export type Railway = {
  profile: GaugeProfile
  network: Network
  trains: Train[]
  newId: (kind: 'track' | 'joint') => string
  warnings: Set<string>
}

// Bound chord error before testing candidate line segments. The actual cut
// positions below come from the original cubics, never from this polyline.
function flatten([a, p, q, b]: Cubic, out: Piece[], lo = 0, hi = 1) {
  const error = Math.max(
    horizontal(subtract(p, lerp(a, b, 1 / 3))),
    horizontal(subtract(q, lerp(a, b, 2 / 3))),
  )
  if (error < 0.005 || hi - lo <= 1 / 1024) {
    out.push({ a, b, lo, hi })
    return
  }
  const v = lerp(a, p, 0.5),
    w = lerp(p, q, 0.5),
    x = lerp(q, b, 0.5)
  const y = lerp(v, w, 0.5),
    z = lerp(w, x, 0.5)
  const m = lerp(y, z, 0.5)
  const mid = (lo + hi) / 2
  flatten([a, v, y, m], out, lo, mid)
  flatten([m, z, x, b], out, mid, hi)
}

function separated({ a, b }: Piece, { a: c, b: d }: Piece, margin: number) {
  return (
    Math.max(a.x, b.x) + margin < Math.min(c.x, d.x) ||
    Math.max(c.x, d.x) + margin < Math.min(a.x, b.x) ||
    Math.max(a.z, b.z) + margin < Math.min(c.z, d.z) ||
    Math.max(c.z, d.z) + margin < Math.min(a.z, b.z)
  )
}

function projection(p: Point, a: Point, d: Point) {
  const n = d.x * d.x + d.z * d.z
  return n === 0 ? 0 : ((p.x - a.x) * d.x + (p.z - a.z) * d.z) / n
}

function near(p: Point, { a, b }: Piece, width: number, height: number) {
  const u = Math.max(0, Math.min(1, projection(p, a, subtract(b, a))))
  const d = subtract(p, lerp(a, b, u))
  return horizontal(d) < width - EPS && Math.abs(d.y) < height - EPS
}

function endpoint(span: Span, t: number) {
  return t <= 1e-8 ? span.track.a : t >= 1 - 1e-8 ? span.track.b : undefined
}

function intersection(a: Road, b: Road, s: Piece, v: Piece, clearance: number) {
  if (separated(s, v, EPS)) return
  const r = subtract(s.b, s.a),
    q = subtract(v.b, v.a),
    delta = subtract(v.a, s.a)
  const det = cross(r, q)
  if (Math.abs(det) < 1e-12 * horizontal(r) * horizontal(q) + 1e-14) {
    if (Math.abs(cross(delta, r)) > EPS * horizontal(r)) return
    const t0 = projection(v.a, s.a, r),
      t1 = projection(v.b, s.a, r)
    const low = Math.max(0, Math.min(t0, t1)),
      high = Math.min(1, Math.max(t0, t1))
    if ((high - low) * horizontal(r) > EPS) {
      const p = lerp(s.a, s.b, (low + high) / 2)
      const x = a.span.nearest(p, true).position,
        y = b.span.nearest(p, true).position
      check(
        horizontal(subtract(x, y)) > EPS || Math.abs(x.y - y.y) >= clearance - EPS,
        'These rails overlap. Move the new line to one side or give it more height.',
      )
    }
    return
  }
  const f = cross(delta, q) / det,
    g = cross(delta, r) / det
  if (f < -EPS || f > 1 + EPS || g < -EPS || g > 1 + EPS) return
  let t = s.lo + (s.hi - s.lo) * f
  let u = v.lo + (v.hi - v.lo) * g
  for (let i = 0; i < 8; i++) {
    const x = evaluate(a.curve, t),
      y = evaluate(b.curve, u)
    const gap = subtract(y.point, x.point)
    if (horizontal(gap) < 1e-9) {
      if (t < -1e-8 || t > 1 + 1e-8 || u < -1e-8 || u > 1 + 1e-8) return
      return { t, u, p: x.point, q: y.point }
    }
    const den = cross(x.velocity, y.velocity)
    if (Math.abs(den) < 1e-12) return
    t += cross(gap, y.velocity) / den
    u += cross(gap, x.velocity) / den
    if (!Number.isFinite(t + u) || t < -0.05 || t > 1.05 || u < -0.05 || u > 1.05) return
  }
}

function mark(joint: Joint, span: Span, t: number, p: Point) {
  const node = endpoint(span, t)
  if (node) joint.nodes.add(node)
  else if (!joint.cuts.has(span.track.id)) {
    const s = span.nearest(p, false).cursor.s
    check(
      Math.min(s, span.length - s) >= 0.05,
      'Move the crossing a few centimetres away from the next joint.',
    )
    joint.cuts.set(span.track.id, s)
  }
}

function road(span: Span): Road {
  const curve = cubic(span)
  const pieces: Piece[] = []
  flatten(curve, pieces)
  return { span, curve, pieces }
}

function inspect(a: Road, b: Road, { warnings, profile }: Railway, joints?: Joint[]) {
  const self = a === b
  const left = a.span.track,
    right = b.span.track
  const bridges = left.structure === 'bridge' && right.structure === 'bridge'
  const width = bridges ? BRIDGE_CENTRES : profile.centres
  const clearance = profile.clearHeight
  let joined = left.a === right.a || left.a === right.b || left.b === right.a || left.b === right.b
  let close = false
  for (let i = 0; i < a.pieces.length; i++) {
    const s = a.pieces[i]
    for (let j = self ? i + 2 : 0; j < b.pieces.length; j++) {
      const v = b.pieces[j]
      if (separated(s, v, width)) continue
      const hit = joints && intersection(a, b, s, v, clearance)
      if (!hit || !joints) {
        if (!joined && !close)
          close =
            near(s.a, v, width, clearance) ||
            near(s.b, v, width, clearance) ||
            near(v.a, s, width, clearance) ||
            near(v.b, s, width, clearance)
        continue
      }
      const { t, u, p, q } = hit
      const x = endpoint(a.span, t),
        y = endpoint(b.span, u)
      if (x && x === y) continue
      check(!self, 'The curve folds back across itself. Ease the bend or use two spans.')
      const height = Math.abs(p.y - q.y)
      if (height >= clearance - EPS) continue
      check(
        height <= AT_GRADE,
        `Match the rail heights at the crossing or allow ${clearance} m of headroom.`,
      )
      joined = true
      let joint = joints.find(
        (k) => horizontal(subtract(p, k.point)) < EPS && Math.abs(p.y - k.point.y) <= AT_GRADE,
      )
      if (!joint) {
        joint = { point: p, nodes: new Set(), cuts: new Map() }
        joints.push(joint)
      }
      mark(joint, a.span, t, p)
      mark(joint, b.span, u, q)
    }
  }
  if (close && !joined)
    warnings.add(
      bridges
        ? `Bridge tracks are less than ${width} m apart. Their structures may overlap.`
        : `Nearby rails are less than ${width} m apart. Check vehicle clearance.`,
    )
}

/** Changing a deck alone must not split tracks or re-route trains. */
export function bridgeSpacing(draft: Railway, graph: RailGraph, id: string) {
  const deck = road(graph.span(id))
  for (const track of draft.network.tracks) {
    if (track.id !== id && track.structure === 'bridge')
      inspect(deck, road(graph.span(track.id)), draft)
  }
}

/** Split from b towards a so every pending distance remains on the original ID.
 * Temporary split nodes allow each train to retain its route until both lines
 * are ready to share the crossing. */
export function joinCrossings(draft: Railway, graph: RailGraph, changed: Set<string>) {
  const { network, trains, newId } = draft
  const joints: Joint[] = []
  const roads = network.tracks.map((track) => road(graph.span(track.id)))
  for (let i = 0; i < roads.length; i++) {
    const a = roads[i]
    if (!changed.has(a.span.track.id)) continue
    for (let j = 0; j < roads.length; j++) {
      if (j < i && changed.has(roads[j].span.track.id)) continue
      inspect(a, roads[j], draft, joints)
    }
  }

  const cuts = new Map<string, { s: number; joint: Joint }[]>()
  for (const joint of joints) {
    const ends = network.tracks.reduce(
      (count, t) => count + Number(joint.nodes.has(t.a)) + Number(joint.nodes.has(t.b)),
      0,
    )
    check(ends + 2 * joint.cuts.size <= 4, 'Move the crossing clear of the existing points.')
    for (const [id, s] of joint.cuts) {
      const events = cuts.get(id) ?? []
      events.push({ s, joint })
      cuts.set(id, events)
    }
  }
  const parts = new Map<string, string[]>()
  for (const [track, events] of cuts) {
    const ids: string[] = []
    for (const { joint, s } of events.sort((a, b) => b.s - a.s)) {
      const next = newId('track')
      const node = splitTrack(network, trains, track, s, newId('joint'), next)
      joint.nodes.add(node.id)
      ids.unshift(next)
    }
    parts.set(track, [track, ...ids])
  }

  const aliases = new Map<string, string>()
  const nodes = new Map(network.nodes.map((n) => [n.id, n]))
  const edited = new Set([...changed].flatMap((id) => parts.get(id) ?? [id]))
  const preserved = new Set(
    network.tracks.filter((t) => !edited.has(t.id)).flatMap((t) => [t.a, t.b]),
  )
  for (const joint of joints) {
    // Keep the old span's exact running height and bring the new one to meet it.
    const ids = [...joint.nodes]
    const target = ids.find((id) => preserved.has(id)) ?? ids[0]
    for (const id of ids) if (id !== target) aliases.set(id, target)
  }
  for (const track of network.tracks) {
    for (const key of ['a', 'b'] as const) {
      const from = nodes.get(track[key])
      const target = aliases.get(track[key])
      const to = target && nodes.get(target)
      if (!from || !to) continue
      const handle = key === 'a' ? 'c1' : 'c2'
      if (track[handle]) track[handle] = offset(track[handle], subtract(to, from))
      track[key] = to.id
    }
  }
  network.nodes = network.nodes.filter((n) => !aliases.has(n.id))
  return { aliases, parts }
}
