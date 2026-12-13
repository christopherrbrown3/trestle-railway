import { check, EPS } from './geometry.ts'
import type { RailGraph, Sign } from './graph.ts'
import { extend, intervals, type Occupied, type Run, runFor, snapshot } from './route.ts'
import type { Train } from './types.ts'

const ACCELERATION = 1.25
const BRAKING = 2.2
const GAP = 1
const LOCK = 3

type Claim = { tracks: Map<string, Occupied[]>; nodes: Set<string> }

function margin(graph: RailGraph, node: string) {
  return graph.isJunction(node) ? LOCK : GAP / 2
}

// A claim covers the actual train, optionally extended to its stopping point.
function claim(graph: RailGraph, run: Run, reach = 0): Claim {
  const tracks = new Map<string, Occupied[]>()
  const nodes = new Set<string>()
  const occupied = new Set<string>()
  const low = run.tail + Math.min(0, reach)
  const high = run.nose + Math.max(0, reach)
  // Follow the approach across short edit fragments so that splitting a track
  // just before the points cannot accidentally shorten their lock distance.
  extend(graph, run.sections, -1, low - LOCK)
  extend(graph, run.sections, 1, high + LOCK)
  for (const section of run.sections) {
    const x = section.end
    if (x <= low - LOCK || x >= high + LOCK) continue
    const node = graph.endpoint(section, 1)
    if (!reach && x > low + EPS && x < high - EPS) {
      check(!occupied.has(node), 'Train crosses itself')
      occupied.add(node)
    }
    const buffer = margin(graph, node)
    if (x > low - buffer + EPS && x < high + buffer - EPS) nodes.add(node)
  }
  for (const range of intervals(run, low, high)) {
    const existing = tracks.get(range.track) ?? []
    if (!reach) {
      check(
        existing.every((r) => r.to <= range.from + EPS || r.from >= range.to - EPS),
        'Train overlaps itself',
      )
    }
    existing.push(range)
    tracks.set(range.track, existing)
  }
  return { tracks, nodes }
}

function conflicts(a: Claim, b: Claim) {
  for (const node of a.nodes) if (b.nodes.has(node)) return true
  for (const [id, ranges] of a.tracks) {
    const other = b.tracks.get(id)
    if (
      other &&
      ranges.some((p) => other.some((q) => q.from < p.to + GAP - EPS && q.to > p.from - GAP + EPS))
    )
      return true
  }
  return false
}

export function canPlaceTrain(graph: RailGraph, train: Train, otherTrains: readonly Train[] = []) {
  try {
    const own = claim(graph, runFor(graph, train))
    return otherTrains.every(
      (other) =>
        other === train ||
        (other.id !== train.id && !conflicts(own, claim(graph, runFor(graph, other)))),
    )
  } catch (error) {
    if (error instanceof RangeError) return false
    throw error
  }
}

export function switchLocked(graph: RailGraph, trains: readonly Train[], nodeId: string) {
  return trains.some((train) => claim(graph, runFor(graph, train)).nodes.has(nodeId))
}

export function setSwitch(
  graph: RailGraph,
  trains: readonly Train[],
  nodeId: string,
  trackId: string,
) {
  if (!graph.branches(nodeId).includes(trackId) || switchLocked(graph, trains, nodeId)) return false
  Object.defineProperty(graph.network.switches, nodeId, {
    value: trackId,
    enumerable: true,
    configurable: true,
    writable: true,
  })
  return true
}

/** Project occupied intervals onto the approach, including oppositely laid tracks. */
function clearance(graph: RailGraph, run: Run, sign: Sign, claims: Map<string, Claim>, look: number) {
  const tip = sign === 1 ? run.nose : run.tail
  const end = extend(graph, run.sections, sign, tip + sign * look)
  let free = (end - tip) * sign
  const crossed = new Map<string, number>()
  for (let i = 0; i < run.sections.length; i++) {
    const section = run.sections[sign === 1 ? i : run.sections.length - 1 - i]
    const near = sign === 1 ? section.start - tip : tip - section.end
    const far = sign === 1 ? section.end - tip : tip - section.start
    if (far <= run.tail - run.nose + EPS) continue
    const node = graph.endpoint(section, sign)
    // A new route can circle back into the same consist at a junction.
    const previous = crossed.get(node)
    if (previous !== undefined && far - previous < run.nose - run.tail - EPS) {
      free = Math.min(free, far - margin(graph, node))
    }
    crossed.set(node, far)
    if (far < -EPS) continue
    for (const [id, other] of claims) {
      if (id === run.train.id) continue
      if (other.nodes.has(node)) free = Math.min(free, far - margin(graph, node))
      const spans = other.tracks.get(section.track)
      if (!spans) continue
      for (const range of spans) {
        const first = section.dir === sign ? near + range.from : far - range.to
        const last = section.dir === sign ? near + range.to : far - range.from
        if (last >= -EPS) free = Math.min(free, first - GAP)
      }
    }
  }
  return Math.max(0, free)
}

function advance(graph: RailGraph, run: Run, dt: number, claims: Map<string, Claim>) {
  const train = run.train
  const v = Math.abs(train.speed)
  const sign: Sign = train.speed === 0 ? train.direction : train.speed < 0 ? -1 : 1
  const target = train.brake || train.direction !== sign ? 0 : train.throttle * run.limit
  const possible = v + ACCELERATION * dt
  const look = (possible * possible) / (2 * BRAKING) + possible * dt + LOCK + GAP
  const free = clearance(graph, run, sign, claims, look)
  // Solve (v+w)dt/2 + w²/(2a) <= free for next speed w. This includes
  // travel during this tick, keeping the leading coupler inside the buffer.
  const half = (BRAKING * dt) / 2
  const safe = Math.sqrt(Math.max(0, half * half + 2 * BRAKING * free - 2 * half * v)) - half
  const deceleration = train.brake || train.direction !== sign ? BRAKING : 1
  const desired = Math.min(possible, Math.max(target, v - deceleration * dt))
  let speed = Math.min(desired, Math.max(0, v - BRAKING * dt, safe))
  let travel = ((v + speed) * dt) / 2
  if (travel + EPS >= free) {
    travel = free
    speed = 0
  }
  if (claims.size > 1) {
    const reach = Math.min(free, travel + (speed * speed) / (2 * BRAKING))
    claims.set(train.id, claim(graph, run, sign * reach))
  }
  Object.assign(train, snapshot(run, sign * travel), { speed: speed === 0 ? 0 : sign * speed })
}

/** Mutates the supplied trains. Ties in competing route reservations use train ID. */
export function stepTrains(graph: RailGraph, trains: readonly Train[], seconds: number) {
  check(Number.isFinite(seconds) && seconds >= 0 && seconds <= 3600, 'Invalid time step')
  if (!trains.length) return
  const ordered = [...trains].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
  const steps = Math.max(1, Math.ceil(seconds * 60))
  const dt = seconds / steps
  for (let i = 0; i < steps; i++) {
    const runs = ordered.map((train) => runFor(graph, train))
    const claims = new Map<string, Claim>()
    for (const run of runs) {
      const current = claim(graph, run)
      check(!claims.has(run.train.id), 'Duplicate train ID')
      for (const other of claims.values())
        check(!conflicts(current, other), 'Train placement conflict')
      claims.set(run.train.id, current)
    }
    // Respect every moving train's existing stopping distance before granting
    // extra travel. Opposing trains can then brake together on the same line.
    if (dt && claims.size > 1) {
      for (const run of runs) {
        const { speed, id } = run.train
        if (!speed) continue
        const sign = speed > 0 ? 1 : -1
        const stop = (speed * speed) / (2 * BRAKING)
        const free = clearance(graph, run, sign, claims, stop + LOCK + GAP)
        claims.set(id, claim(graph, run, sign * Math.min(free, stop)))
      }
    }
    for (const run of runs) {
      if (dt === 0) Object.assign(run.train, snapshot(run, 0))
      else advance(graph, run, dt, claims)
    }
  }
}
