import { check, dot, EPS, lerp, type Sample, subtract, unit } from './geometry.ts'
import type { Leg, RailGraph, Sign } from './graph.ts'
import { type Cursor, STOCK, type Train, type Vehicle } from './types.ts'

const MAX_SPEED = Math.max(...Object.values(STOCK).map((vehicle) => vehicle.maxSpeed))

/** Signed metres relative to the locomotive. The nose always faces increasing x. */
export type Section = Leg & { start: number; end: number }
export type Run = {
  train: Train
  sections: Section[]
  tail: number
  nose: number
  limit: number
}

/**
 * A vehicle on its rails. `position` is the model origin, midway between the two body
 * pivots `front` and `rear`, and `tangent` follows their chord. `trucks` are the extra
 * guided trucks of `STOCK`, in its order, each on the rails beneath its place on the body.
 */
export type VehiclePose = Sample & { vehicle: Vehicle; front: Sample; rear: Sample; trucks: Sample[] }
export type Occupied = { track: string; from: number; to: number }

function edge(sections: Section[], sign: Sign) {
  return sign === 1 ? sections[sections.length - 1] : sections[0]
}

function boundary(section: Section, sign: Sign) {
  return sign === 1 ? section.end : section.start
}

/** Follow a saved route under the vehicles, live points beyond either coupler. */
export function extend(
  graph: RailGraph,
  sections: Section[],
  sign: Sign,
  goal: number,
  saved?: string[],
) {
  let current = edge(sections, sign)
  const added: Section[] = []
  while ((goal - boundary(current, sign)) * sign > EPS) {
    const next = graph.next(current, sign, saved?.[added.length])
    if (!next) break
    const length = graph.length(next.track)
    const start = sign === 1 ? current.end : current.start - length
    current = { ...next, start, end: sign === 1 ? start + length : current.start }
    added.push(current)
    // A valid consist can occupy each track once, plus two ends of a loop.
    if (saved) check(added.length <= graph.network.tracks.length, 'Train overlaps itself')
  }
  if (added.length) {
    if (sign === 1) sections.push(...added)
    else sections.unshift(...added.reverse())
  }
  return boundary(current, sign)
}

export function runFor(graph: RailGraph, train: Train): Run {
  check(train && typeof train.id === 'string' && train.id.length, 'Missing train ID')
  check(train.direction === 1 || train.direction === -1, 'Invalid direction')
  check(typeof train.brake === 'boolean', 'Invalid brake')
  check(Number.isFinite(train.speed) && Math.abs(train.speed) <= MAX_SPEED, 'Invalid speed')
  check(
    Number.isFinite(train.throttle) && train.throttle >= 0 && train.throttle <= 1,
    'Invalid throttle',
  )
  check(Array.isArray(train.vehicles) && train.vehicles.length > 0, 'Empty train')
  let length = 0
  let limit = Infinity
  for (const vehicle of train.vehicles) {
    check(typeof vehicle === 'string' && Object.hasOwn(STOCK, vehicle), 'Unknown vehicle')
    length += STOCK[vehicle].length
    limit = Math.min(limit, STOCK[vehicle].maxSpeed)
  }
  const nose = STOCK[train.vehicles[0]].length / 2
  const tail = nose - length
  const { cursor, route } = train
  check(cursor && (cursor.dir === 1 || cursor.dir === -1), 'Invalid cursor')
  const { track, dir, s } = cursor
  const size = graph.length(track)
  check(Number.isFinite(s) && s >= -EPS && s <= size + EPS, 'Cursor outside track')
  const start = dir === 1 ? -s : s - size
  const sections: Section[] = [{ track, dir, start, end: start + size }]
  if (route !== undefined) {
    for (const side of [route?.behind, route?.ahead]) {
      check(
        Array.isArray(side) &&
          side.length <= graph.network.tracks.length &&
          side.every((id) => typeof id === 'string'),
        'Invalid route',
      )
      for (const id of side) graph.length(id)
    }
  }
  check(extend(graph, sections, -1, tail, route?.behind ?? []) <= tail + EPS, 'Tail beyond buffer')
  check(extend(graph, sections, 1, nose, route?.ahead ?? []) >= nose - EPS, 'Nose beyond buffer')
  return { train, sections, tail, nose, limit }
}

function distanceOn(section: Section, x: number) {
  const s = section.dir === 1 ? x - section.start : section.end - x
  return Math.max(0, Math.min(section.end - section.start, s))
}

function locate(sections: Section[], x: number) {
  let left = 0
  let right = sections.length - 1
  while (left < right) {
    const mid = (left + right) >>> 1
    if (sections[mid].end < x) left = mid + 1
    else right = mid
  }
  return left
}

function cursorAt(section: Section, x: number): Cursor {
  return { track: section.track, dir: section.dir, s: distanceOn(section, x) }
}

/** Keep just the portions beneath the train, including the front overhang. */
export function snapshot(run: Run, shift: number): Pick<Train, 'cursor' | 'route'> {
  const { sections, nose, tail } = run
  let center = locate(sections, shift)
  const old = run.train.cursor
  if (shift === 0 && center + 1 < sections.length && Math.abs(sections[center].end) < EPS) {
    const next = cursorAt(sections[center + 1], 0)
    if (old.track === next.track && old.dir === next.dir && Math.abs(old.s - next.s) < EPS) center++
  }
  const behind: string[] = []
  const ahead: string[] = []
  for (let i = center - 1; i >= 0 && sections[i].end > tail + shift + EPS; i--)
    behind.push(sections[i].track)
  for (let i = center + 1; i < sections.length && sections[i].start < nose + shift - EPS; i++)
    ahead.push(sections[i].track)
  return { cursor: cursorAt(sections[center], shift), route: { behind, ahead } }
}

export function intervals(run: Run, low = run.tail, high = run.nose): Occupied[] {
  const result: Occupied[] = []
  for (const section of run.sections) {
    const a = Math.max(section.start, low)
    const b = Math.min(section.end, high)
    if (b - a <= EPS) continue
    const s = distanceOn(section, a)
    const t = distanceOn(section, b)
    result.push({ track: section.track, from: Math.min(s, t), to: Math.max(s, t) })
  }
  return result
}

export function occupancy(graph: RailGraph, train: Train): Occupied[] {
  return intervals(runFor(graph, train))
}

/** The rigid vehicle frame spans the two independently oriented bogie pivots. */
export function trainPoses(graph: RailGraph, train: Train): VehiclePose[] {
  const { sections, nose } = runFor(graph, train)
  const sample = (x: number) => graph.sample(cursorAt(sections[locate(sections, x)], x))
  let coupler = nose
  return train.vehicles.map((vehicle) => {
    const { length, wheelbase, offset = 0, trucks = [] } = STOCK[vehicle]
    // The pivots straddle the model origin, which sits `offset` ahead of the length centre.
    const origin = coupler - length / 2 + offset
    coupler -= length
    let half = wheelbase / 2
    let front = sample(origin + half)
    let rear = sample(origin - half)
    // The wheelbase is a rigid chord. Solve symmetrically for the slightly
    // longer distance along curved rails using the two end tangents.
    for (let iteration = 0; iteration < 4; iteration++) {
      const chord = subtract(front.position, rear.position)
      const size = Math.sqrt(dot(chord, chord))
      const error = wheelbase - size
      if (Math.abs(error) < 1e-8) break
      const slope = (dot(chord, front.tangent) + dot(chord, rear.tangent)) / size
      if (!(slope > 0)) break
      const next = half + error / slope
      if (next < wheelbase / 2 || next > length / 2) break
      half = next
      front = sample(origin + half)
      rear = sample(origin - half)
    }
    const position = lerp(front.position, rear.position, 0.5)
    const tangent = unit(subtract(front.position, rear.position))
    // Each extra truck rides the rails where its pin on the body centre line projects, so
    // on a curve it swings out from under the frame as a pilot truck does.
    const extra = trucks.map((x) => {
      let along = origin + x
      let truck = sample(along)
      for (let iteration = 0; iteration < 4; iteration++) {
        const error = x - dot(subtract(truck.position, position), tangent)
        if (Math.abs(error) < 1e-8) break
        const slope = dot(truck.tangent, tangent)
        if (!(slope > 0)) break
        along += error / slope
        truck = sample(along)
      }
      return truck
    })
    return { vehicle, position, tangent, front, rear, trucks: extra }
  })
}
