import { check, checkPoint, dot, type Hit, Span } from './geometry.ts'
import type { Cursor, Network, Point } from './types.ts'

export type Sign = 1 | -1
export type Leg = Pick<Cursor, 'track' | 'dir'>
type Port = Leg & { tangent: Point }
type Junction = {
  ports: Port[]
  stem?: Port
  branches?: Port[]
  pairs?: Map<Port, Port>
}

export function orient(dir: Sign, sign: Sign): Sign {
  return dir === sign ? 1 : -1
}

function junction(ports: Port[]): Junction {
  if (ports.length < 3) return { ports }
  check(new Set(ports.map((p) => p.track)).size === ports.length, 'Split a loop before branching it')
  check(ports.length <= 32, 'Too many tracks at one node')
  const alignment = (a: Port, b: Port) => dot(a.tangent, b.tangent)
  if (ports.length === 4) {
    // A diamond has two through pairs. Preserve each line across the node.
    const [a, b, c, d] = ports
    let best = -0.5
    let pairs: Map<Port, Port> | undefined
    for (const [x, y, z] of [
      [b, c, d],
      [c, b, d],
      [d, b, c],
    ]) {
      const worst = Math.max(alignment(a, x), alignment(y, z))
      if (worst < best) {
        best = worst
        pairs = new Map([
          [a, x],
          [x, a],
          [y, z],
          [z, y],
        ])
      }
    }
    if (pairs) return { ports, pairs }
  }
  // A turnout's common leg most nearly opposes the fan of diverging legs.
  const score = (p: Port) => ports.reduce((n, other) => n + alignment(p, other), 0)
  const stem = ports.reduce((a, b) => (score(a) <= score(b) ? a : b))
  const branches = ports
    .filter((p) => p !== stem)
    .sort((a, b) => alignment(stem, a) - alignment(stem, b))
  return { ports, stem, branches }
}

function checkId(id: string) {
  check(typeof id === 'string' && id.trim().length > 0, 'Invalid ID')
}

/** Geometry is compiled once. Switch state stays live in network.switches. */
export class RailGraph {
  readonly network: Network
  private readonly spans = new Map<string, Span>()
  private readonly junctions = new Map<string, Junction>()

  constructor(network: Network) {
    this.network = network
    check(network && Array.isArray(network.nodes) && Array.isArray(network.tracks), 'Invalid network')
    check(
      network.switches && typeof network.switches === 'object' && !Array.isArray(network.switches),
      'Invalid switches',
    )
    const nodes = new Map<string, Point>()
    const ports = new Map<string, Port[]>()
    for (const node of network.nodes) {
      checkPoint(node)
      checkId(node.id)
      check(!nodes.has(node.id), 'Duplicate node ID')
      nodes.set(node.id, node)
      ports.set(node.id, [])
    }
    for (const track of network.tracks) {
      checkId(track?.id)
      check(!this.spans.has(track.id), 'Duplicate track ID')
      check(['ground', 'bridge', 'tunnel'].includes(track.structure), 'Unknown track structure')
      const a = nodes.get(track.a)
      const b = nodes.get(track.b)
      check(a && b, 'Missing track endpoint')
      const span = new Span(track, a, b)
      this.spans.set(track.id, span)
      ports.get(track.a)?.push({ track: track.id, dir: 1, tangent: span.sample(0, 1).tangent })
      ports
        .get(track.b)
        ?.push({ track: track.id, dir: -1, tangent: span.sample(span.length, -1).tangent })
    }
    for (const [id, ends] of ports) this.junctions.set(id, junction(ends))
  }

  span(id: string): Span {
    const span = this.spans.get(id)
    check(span, 'Unknown track')
    return span
  }

  length(id: string): number {
    return this.span(id).length
  }

  sample(cursor: Cursor) {
    return this.span(cursor.track).sample(cursor.s, cursor.dir)
  }

  nearestOnTrack(id: string, point: Point, horizontal = false): Hit {
    checkPoint(point)
    return this.span(id).nearest(point, horizontal)
  }

  nearest(point: Point, horizontal = false): Hit | undefined {
    checkPoint(point)
    let best: Hit | undefined
    for (const span of this.spans.values()) {
      const hit = span.nearest(point, horizontal)
      if (!best || hit.distance < best.distance) best = hit
    }
    return best
  }

  isJunction(nodeId: string): boolean {
    return (this.junctions.get(nodeId)?.ports.length ?? 0) >= 3
  }

  branches(nodeId: string): string[] {
    return this.junctions.get(nodeId)?.branches?.map((p) => p.track) ?? []
  }

  selected(nodeId: string): string | undefined {
    const branches = this.junctions.get(nodeId)?.branches
    if (!branches) return
    const switches = this.network.switches
    const id = Object.hasOwn(switches, nodeId) ? switches[nodeId] : undefined
    return branches.find((p) => p.track === id)?.track ?? branches[0].track
  }

  endpoint(leg: Leg, sign: Sign): string {
    const track = this.span(leg.track).track
    return leg.dir === sign ? track.b : track.a
  }

  /** Extend an oriented route. A saved leg can override points under a consist. */
  next(leg: Leg, sign: Sign, saved?: string): Leg | undefined {
    const nodeId = this.endpoint(leg, sign)
    const node = this.junctions.get(nodeId)
    check(node, 'Unknown node')
    const from = node.ports.find((p) => p.track === leg.track && p.dir !== orient(leg.dir, sign))
    check(from, 'Invalid arrival')
    let to: Port | undefined
    if (node.stem) {
      const branch = saved ?? this.selected(nodeId)
      to = from === node.stem ? node.branches?.find((p) => p.track === branch) : node.stem
    } else if (node.pairs) to = node.pairs.get(from)
    else to = node.ports.find((p) => p !== from)
    check(saved === undefined || to?.track === saved, 'Disconnected train route')
    if (to) return { track: to.track, dir: orient(to.dir, sign) }
  }

  /** Walk in metres relative to the nose, preserving orientation even in reverse. */
  offset(cursor: Cursor, metres: number): Cursor {
    check(Number.isFinite(metres), 'Invalid offset')
    this.sample(cursor)
    const sign: Sign = metres >= 0 ? 1 : -1
    let left = Math.abs(metres)
    let travelled = 0
    let current = { ...cursor }
    const seen = new Map<string, number>()
    while (left > 0) {
      const increasing = current.dir === sign
      const end = increasing ? this.length(current.track) : 0
      const room = Math.abs(end - current.s)
      if (left <= room) {
        current.s += increasing ? left : -left
        break
      }
      left -= room
      travelled += room
      const next = this.next(current, sign)
      if (!next) return { ...current, s: end }
      current = { ...next, s: next.dir === sign ? 0 : this.length(next.track) }
      const key = `${next.dir}/${next.track}`
      const previous = seen.get(key)
      if (previous !== undefined) {
        // Accumulate small span lengths independently of a possibly enormous offset.
        const period = travelled - previous
        check(period > 0, 'Offset exceeds numeric precision')
        if (left > period) left = left % period || period
        seen.clear()
      } else seen.set(key, travelled)
    }
    return current
  }
}
