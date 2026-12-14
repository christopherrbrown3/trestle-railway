import { check } from '../rail/geometry.ts'
import {
  type Cursor,
  canPlaceTrain,
  type Point,
  RailGraph,
  STOCK,
  stepTrains,
  type Train,
  type Vehicle,
} from '../rail/index.ts'
import type { Layout } from '../world/types.ts'

export const STARTER: Vehicle[] = ['electric', 'coach', 'coach']
const COLORS = ['#b72724', '#1f5a4a', '#2c4a7a', '#7a4a1f', '#5a2c6e']

export function trainLength(vehicles: readonly Vehicle[]) {
  return vehicles.reduce((sum, v) => sum + STOCK[v].length, 0)
}

function freeId(layout: Layout) {
  const used = new Set(layout.trains.map((t) => t.id))
  let n = layout.trains.length + 1
  while (used.has(`train-${n}`)) n++
  return `train-${n}`
}

export type Consist = { vehicles: readonly Vehicle[]; name?: string; color?: string }

/** A parked consist facing +s. The cursor marks the centre of the locomotive. */
export function starterTrain(
  layout: Layout,
  cursor: Cursor,
  consist: Consist = { vehicles: STARTER },
): Train {
  const n = layout.trains.length
  const names = new Set(layout.trains.map((t) => t.name))
  const base = consist.name ?? 'Local'
  let name = base
  for (let k = 2; names.has(name); k++) name = `${base} ${k}`
  return {
    id: freeId(layout),
    name,
    vehicles: [...consist.vehicles],
    color: consist.color ?? COLORS[n % COLORS.length],
    cursor: { ...cursor },
    speed: 0,
    throttle: 0,
    direction: 1,
    brake: false,
    lights: true,
  }
}

/**
 * Settle a stationary train near the requested spot, trying the other way round
 * and then short shifts along the line before refusing. Mutates `train.cursor`.
 */
function settle(graph: RailGraph, train: Train, others: readonly Train[], dirs: (1 | -1)[]) {
  const wanted = train.cursor
  const length = trainLength(train.vehicles)
  const shifts = [0]
  for (let d = 2; d <= length; d += 2) shifts.push(d, -d)
  for (const shift of shifts) {
    for (const dir of dirs) {
      const moved = graph.offset({ ...wanted, dir: 1 }, shift)
      // Walking onto a track laid the other way round reverses the meaning of dir.
      const cursor: Cursor = {
        track: moved.track,
        s: moved.s,
        dir: moved.dir === 1 ? dir : dir === 1 ? -1 : 1,
      }
      Object.assign(train, { cursor, speed: 0 })
      delete train.route
      if (canPlaceTrain(graph, train, others)) return
    }
  }
  train.cursor = wanted
  throw new RangeError(
    `There is no room for ${trainLength(train.vehicles)} m of train here. Try a longer stretch of track.`,
  )
}

/** Facing that keeps the locomotive pointing the same way on the map. */
function facing(graph: RailGraph, cursor: Cursor, heading?: Point): (1 | -1)[] {
  if (!heading) return [cursor.dir, cursor.dir === 1 ? -1 : 1]
  const t = graph.sample({ ...cursor, dir: 1 }).tangent
  return t.x * heading.x + t.z * heading.z >= 0 ? [1, -1] : [-1, 1]
}

export function placeTrain(layout: Layout, cursor: Cursor, consist?: Consist) {
  check(layout.trains.length < 64, 'The layout already runs as many trains as it can show.')
  const graph = new RailGraph(layout.network)
  const train = starterTrain(layout, cursor, consist)
  settle(graph, train, layout.trains, facing(graph, cursor))
  layout.trains.push(train)
  stepTrains(graph, layout.trains, 0)
  return train
}

export function trainOf(layout: Layout, id: string) {
  const train = layout.trains.find((t) => t.id === id)
  check(train, 'That train has changed. Pick it again.')
  return train
}

/** Lift a train and set it down elsewhere, keeping its heading where possible. */
export function moveTrain(layout: Layout, id: string, cursor: Cursor) {
  const graph = new RailGraph(layout.network)
  const train = trainOf(layout, id)
  const before = graph.sample(train.cursor).tangent
  const others = layout.trains.filter((t) => t !== train)
  train.cursor = { ...cursor }
  settle(graph, train, others, facing(graph, cursor, before))
  stepTrains(graph, layout.trains, 0)
  return train
}

/** Rename, recolour or re-form a train, sliding it along if it grew. */
export function reformTrain(layout: Layout, id: string, change: Consist) {
  const graph = new RailGraph(layout.network)
  const train = trainOf(layout, id)
  check(change.vehicles.length > 0, 'A train needs at least a locomotive.')
  const before = {
    vehicles: train.vehicles,
    name: train.name,
    color: train.color,
    cursor: train.cursor,
  }
  Object.assign(train, {
    vehicles: [...change.vehicles],
    ...(change.name ? { name: change.name } : {}),
    ...(change.color ? { color: change.color } : {}),
  })
  const others = layout.trains.filter((t) => t !== train)
  try {
    settle(graph, train, others, [train.cursor.dir, train.cursor.dir === 1 ? -1 : 1])
  } catch (error) {
    delete train.route
    Object.assign(train, before)
    throw error
  }
  stepTrains(graph, layout.trains, 0)
  return train
}

/** Turn the whole consist end for end around the locomotive. */
export function turnTrain(layout: Layout, id: string) {
  const graph = new RailGraph(layout.network)
  const train = trainOf(layout, id)
  const others = layout.trains.filter((t) => t !== train)
  const flipped: 1 | -1 = train.cursor.dir === 1 ? -1 : 1
  settle(graph, train, others, [flipped])
  stepTrains(graph, layout.trains, 0)
  return train
}

export function removeTrain(layout: Layout, id: string) {
  trainOf(layout, id)
  layout.trains = layout.trains.filter((t) => t.id !== id)
}
