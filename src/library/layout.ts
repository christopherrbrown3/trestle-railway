import { Span } from '../rail/geometry.ts'
import { RailGraph } from '../rail/graph.ts'
import { canPlaceTrain, occupancy } from '../rail/index.ts'
import {
  type Cursor,
  type Network,
  type Point,
  type RailNode,
  STOCK,
  type Structure,
  type Track,
  type Train,
  type Vehicle,
} from '../rail/types.ts'
import {
  type Kind,
  type Landscape,
  type Layout,
  objects,
  type Placement,
  type Stroke,
} from '../world/types.ts'

/** The only layout format this build reads and writes. */
export const FORMAT = 1

/**
 * Bounds keep a hand-edited or hostile file from exhausting the tab. Each is
 * several times what the shipped Lichtensee landscape uses (about 2,000 plants,
 * 300 kB of JSON, a 480 × 320 m board).
 */
export const LIMITS = {
  text: 8 * 1024 * 1024,
  depth: 8,
  board: { min: 16, max: 1024 },
  height: { min: -200, max: 1000 },
  name: 120,
  id: 128,
  nodes: 4000,
  tracks: 4000,
  trains: 64,
  vehicles: 40,
  pieces: 20000,
  strokes: 10000,
  lanes: 500,
  lanePoints: 20000,
  /** Approximate one metre grid cells touched by terrain brushes and lanes. */
  terrainWork: 60_000_000,
} as const

const LANDS: readonly Landscape[] = ['alpine', 'plain', 'winter']
const STRUCTURES: readonly Structure[] = ['ground', 'bridge', 'tunnel']
const VEHICLES = Object.keys(STOCK) as Vehicle[]
const TOP_SPEED = Math.max(...Object.values(STOCK).map((v) => v.maxSpeed))
const SEED = 2 ** 32

/** A layout file or object that cannot be used. The message is written for people. */
export class LayoutError extends Error {
  override name = 'LayoutError'
  readonly path: string
  constructor(path: string, detail: string) {
    super(path ? `${path} ${detail}` : detail)
    this.path = path
  }
}

function fail(path: string, detail: string): never {
  throw new LayoutError(path, detail)
}

function shown(value: unknown) {
  if (value === null) return 'null'
  if (Array.isArray(value)) return 'a list'
  if (typeof value === 'object') return 'an object'
  if (typeof value === 'string')
    return JSON.stringify(value.length > 40 ? `${value.slice(0, 40)}…` : value)
  return String(value)
}

type Fields = Record<string, unknown>

function record(value: unknown, path: string, required: string[], optional: string[] = []): Fields {
  if (value === null || typeof value !== 'object' || Array.isArray(value))
    fail(path, `must be an object, not ${shown(value)}.`)
  for (const key of Object.keys(value)) {
    if (!required.includes(key) && !optional.includes(key))
      fail(path, `has an unexpected field ${shown(key)}.`)
  }
  for (const key of required) if (!Object.hasOwn(value, key)) fail(path, `is missing "${key}".`)
  return value as Fields
}

function list(value: unknown, path: string, max: number, min = 0): unknown[] {
  if (!Array.isArray(value)) fail(path, `must be a list, not ${shown(value)}.`)
  if (value.length > max) fail(path, `has ${value.length} entries; the limit is ${max}.`)
  if (value.length < min) fail(path, `needs at least ${min} ${min === 1 ? 'entry' : 'entries'}.`)
  return value
}

function number(value: unknown, path: string, min: number, max: number, integer = false): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < min ||
    value > max ||
    (integer && !Number.isInteger(value))
  )
    fail(
      path,
      `must be ${integer ? 'a whole number' : 'a number'} from ${min} to ${max}, not ${shown(value)}.`,
    )
  return value
}

function text(value: unknown, path: string, max: number): string {
  if (typeof value !== 'string') fail(path, `must be text, not ${shown(value)}.`)
  if (!value.trim()) fail(path, 'must not be blank.')
  if (value.length > max) fail(path, `is longer than ${max} characters.`)
  // biome-ignore lint/suspicious/noControlCharactersInRegex: rejecting control characters is the point
  if (/[\u0000-\u001f\u007f]/.test(value)) fail(path, 'contains a control character.')
  return value
}

function choice<T extends string>(value: unknown, path: string, options: readonly T[]): T {
  if (typeof value !== 'string' || !options.includes(value as T))
    fail(path, `must be one of ${options.join(', ')}, not ${shown(value)}.`)
  return value as T
}

function flag(value: unknown, path: string): boolean {
  if (typeof value !== 'boolean') fail(path, `must be true or false, not ${shown(value)}.`)
  return value
}

function sign(value: unknown, path: string): 1 | -1 {
  if (value !== 1 && value !== -1) fail(path, `must be 1 or -1, not ${shown(value)}.`)
  return value
}

function unique(seen: Set<string>, id: string, path: string) {
  if (seen.has(id)) fail(path, `repeats the ID ${shown(id)}.`)
  seen.add(id)
}

type Board = { width: number; depth: number }

/** Positions on the board, with a margin multiple for curve control points. */
function planar(x: unknown, z: unknown, path: string, board: Board, reach = 1) {
  const w = (board.width / 2) * reach
  const d = (board.depth / 2) * reach
  return { x: number(x, `${path}.x`, -w, w), z: number(z, `${path}.z`, -d, d) }
}

function point(value: unknown, path: string, board: Board, reach: number): Point {
  const p = record(value, path, ['x', 'y', 'z'])
  const { x, z } = planar(p.x, p.z, path, board, reach)
  return { x, y: number(p.y, `${path}.y`, LIMITS.height.min, LIMITS.height.max), z }
}

function rangeMessage(error: unknown): string {
  if (error instanceof RangeError) return error.message.replace(/\.?$/, '.')
  throw error
}

function network(value: unknown, path: string, board: Board): { network: Network; graph: RailGraph } {
  const raw = record(value, path, ['nodes', 'tracks', 'switches'])
  const nodes: RailNode[] = []
  const byId = new Map<string, RailNode>()
  list(raw.nodes, `${path}.nodes`, LIMITS.nodes).forEach((entry, i) => {
    const at = `${path}.nodes[${i}]`
    const n = record(entry, at, ['id', 'x', 'y', 'z'])
    const id = text(n.id, `${at}.id`, LIMITS.id)
    if (byId.has(id)) fail(`${at}.id`, `repeats the ID ${shown(id)}.`)
    const node = { id, ...point({ x: n.x, y: n.y, z: n.z }, at, board, 1) }
    nodes.push(node)
    byId.set(id, node)
  })
  const tracks: Track[] = []
  const byTrack = new Map<string, Track>()
  list(raw.tracks, `${path}.tracks`, LIMITS.tracks).forEach((entry, i) => {
    const at = `${path}.tracks[${i}]`
    const t = record(entry, at, ['id', 'a', 'b', 'structure'], ['c1', 'c2'])
    const id = text(t.id, `${at}.id`, LIMITS.id)
    if (byTrack.has(id)) fail(`${at}.id`, `repeats the ID ${shown(id)}.`)
    const ends = (['a', 'b'] as const).map((key) => {
      const ref = text(t[key], `${at}.${key}`, LIMITS.id)
      const node = byId.get(ref)
      if (!node) fail(`${at}.${key}`, `refers to a missing node ${shown(ref)}.`)
      return { ref, node }
    })
    if (Object.hasOwn(t, 'c1') !== Object.hasOwn(t, 'c2'))
      fail(at, 'needs both control points c1 and c2 for a curve, or neither for a straight.')
    const [a, b] = ends.map((end) => end.ref)
    const curve = Object.hasOwn(t, 'c1')
      ? { c1: point(t.c1, `${at}.c1`, board, 2), c2: point(t.c2, `${at}.c2`, board, 2) }
      : {}
    const track: Track = {
      id,
      a,
      b,
      ...curve,
      structure: choice(t.structure, `${at}.structure`, STRUCTURES),
    }
    try {
      new Span(track, ends[0].node, ends[1].node)
    } catch (error) {
      fail(at, `cannot be laid: ${rangeMessage(error)}`)
    }
    tracks.push(track)
    byTrack.set(id, track)
  })
  const switches: Record<string, string> = {}
  const rawSwitches = record(raw.switches, `${path}.switches`, [], Object.keys(raw.switches ?? {}))
  for (const [node, selected] of Object.entries(rawSwitches)) {
    const at = `${path}.switches[${shown(node)}]`
    if (!byId.has(node)) fail(at, 'refers to a missing node.')
    const id = text(selected, at, LIMITS.id)
    const track = byTrack.get(id)
    if (!track || (track.a !== node && track.b !== node))
      fail(at, `selects ${shown(id)}, which is not a track at that node.`)
    // A plain assignment to "__proto__" would replace the prototype instead.
    Object.defineProperty(switches, node, {
      value: id,
      enumerable: true,
      writable: true,
      configurable: true,
    })
  }
  const result = { nodes, tracks, switches }
  try {
    return { network: result, graph: new RailGraph(result) }
  } catch (error) {
    fail(path, `is not a working track plan: ${rangeMessage(error)}`)
  }
}

function trains(value: unknown, path: string, graph: RailGraph): Train[] {
  const result: Train[] = []
  const ids = new Set<string>()
  const trackCount = graph.network.tracks.length
  list(value, path, LIMITS.trains).forEach((entry, i) => {
    const at = `${path}[${i}]`
    const t = record(
      entry,
      at,
      [
        'id',
        'name',
        'vehicles',
        'color',
        'cursor',
        'speed',
        'throttle',
        'direction',
        'brake',
        'lights',
      ],
      ['route'],
    )
    const id = text(t.id, `${at}.id`, LIMITS.id)
    unique(ids, id, `${at}.id`)
    const vehicles = list(t.vehicles, `${at}.vehicles`, LIMITS.vehicles, 1).map((v, j) =>
      choice(v, `${at}.vehicles[${j}]`, VEHICLES),
    )
    const color = t.color
    if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color))
      fail(`${at}.color`, `must be a colour like "#b72724", not ${shown(color)}.`)
    const c = record(t.cursor, `${at}.cursor`, ['track', 's', 'dir'])
    const track = text(c.track, `${at}.cursor.track`, LIMITS.id)
    if (!graph.network.tracks.some((k) => k.id === track))
      fail(`${at}.cursor.track`, `refers to a missing track ${shown(track)}.`)
    const cursor: Cursor = {
      track,
      s: number(c.s, `${at}.cursor.s`, 0, graph.length(track)),
      dir: sign(c.dir, `${at}.cursor.dir`),
    }
    const train: Train = {
      id,
      name: text(t.name, `${at}.name`, LIMITS.name),
      vehicles,
      color,
      cursor,
      speed: number(t.speed, `${at}.speed`, -TOP_SPEED, TOP_SPEED),
      throttle: number(t.throttle, `${at}.throttle`, 0, 1),
      direction: sign(t.direction, `${at}.direction`),
      brake: flag(t.brake, `${at}.brake`),
      lights: flag(t.lights, `${at}.lights`),
    }
    if (Object.hasOwn(t, 'route')) {
      const r = record(t.route, `${at}.route`, ['behind', 'ahead'])
      const side = (key: 'behind' | 'ahead') =>
        list(r[key], `${at}.route.${key}`, trackCount).map((s, j) =>
          text(s, `${at}.route.${key}[${j}]`, LIMITS.id),
        )
      train.route = { behind: side('behind'), ahead: side('ahead') }
    }
    try {
      occupancy(graph, train)
    } catch (error) {
      fail(at, `does not fit on the track: ${rangeMessage(error)}`)
    }
    result.push(train)
  })
  result.forEach((train, i) => {
    if (!canPlaceTrain(graph, train, result)) fail(`${path}[${i}]`, 'overlaps another train.')
  })
  return result
}

function pieces(value: unknown, path: string, board: Board): Placement[] {
  const ids = new Set<string>()
  return list(value, path, LIMITS.pieces).map((entry, i) => {
    const at = `${path}[${i}]`
    const p = record(entry, at, ['id', 'kind', 'x', 'z', 'yaw', 'scale', 'lift', 'seed'])
    const id = text(p.id, `${at}.id`, LIMITS.id)
    unique(ids, id, `${at}.id`)
    const kind: Kind = choice(p.kind, `${at}.kind`, objects)
    const { x, z } = planar(p.x, p.z, at, board)
    return {
      id,
      kind,
      x,
      z,
      yaw: number(p.yaw, `${at}.yaw`, -1000, 1000),
      scale: number(p.scale, `${at}.scale`, 0.05, 8),
      lift: number(p.lift, `${at}.lift`, -100, 100),
      seed: number(p.seed, `${at}.seed`, -SEED, SEED, true),
    }
  })
}

type Budget = { cells: number }

function spend(budget: Budget, cells: number, path: string) {
  budget.cells += cells
  if (budget.cells > LIMITS.terrainWork)
    fail(
      path,
      'pushes terrain shaping past the limit for one board. Use fewer or smaller brushes and lanes.',
    )
}

function strokes(value: unknown, path: string, board: Board, budget: Budget): Stroke[] {
  return list(value, path, LIMITS.strokes).map((entry, i) => {
    const at = `${path}[${i}]`
    const s = record(entry, at, ['x', 'z', 'radius', 'delta'], ['target'])
    const { x, z } = planar(s.x, s.z, at, board)
    const radius = number(s.radius, `${at}.radius`, 0.1, 100)
    spend(budget, (2 * radius + 2) ** 2, at)
    const target = Object.hasOwn(s, 'target')
      ? { target: number(s.target, `${at}.target`, LIMITS.height.min, LIMITS.height.max) }
      : {}
    const stroke: Stroke = {
      x,
      z,
      radius,
      ...target,
      delta: number(s.delta, `${at}.delta`, -200, 200),
    }
    return stroke
  })
}

function lanes(
  value: unknown,
  path: string,
  board: Board,
  budget: Budget,
): NonNullable<Layout['lanes']> {
  let total = 0
  return list(value, path, LIMITS.lanes).map((entry, i) => {
    const at = `${path}[${i}]`
    const l = record(entry, at, ['width', 'points'])
    const width = number(l.width, `${at}.width`, 0.5, 30)
    const raw = list(l.points, `${at}.points`, LIMITS.lanePoints, 2)
    total += raw.length
    if (total > LIMITS.lanePoints)
      fail(at, `takes the lanes past ${LIMITS.lanePoints} points in total.`)
    const points = raw.map((p, j): [number, number] => {
      const pair = list(p, `${at}.points[${j}]`, 2, 2)
      const { x, z } = planar(pair[0], pair[1], `${at}.points[${j}]`, board)
      return [x, z]
    })
    // The field samples each lane every 2/3 m and shades a disc around every sample.
    const footprint = (width + 3) ** 2
    for (let j = 1; j < points.length; j++) {
      const [x, z] = points[j - 1]
      const [u, v] = points[j]
      spend(budget, (Math.ceil(Math.hypot(u - x, v - z) * 1.5) + 1) * footprint, `${at}.points[${j}]`)
    }
    return { width, points }
  })
}

function checkDepth(source: string) {
  let depth = 0
  let quoted = false
  for (let i = 0; i < source.length; i++) {
    const c = source.charCodeAt(i)
    if (quoted) {
      if (c === 92) i++
      else if (c === 34) quoted = false
    } else if (c === 34) quoted = true
    else if (c === 123 || c === 91) {
      if (++depth > LIMITS.depth)
        fail('', `The layout file nests data more than ${LIMITS.depth} levels deep.`)
    } else if (c === 125 || c === 93) depth--
  }
}

/** Check an already decoded value and return a fresh copy containing only layout fields. */
export function validateLayout(value: unknown): Layout {
  const raw = record(
    value,
    'layout',
    ['version', 'name', 'land', 'seed', 'width', 'depth', 'network', 'trains', 'pieces', 'strokes'],
    ['lanes'],
  )
  if (raw.version !== FORMAT) {
    if (typeof raw.version === 'number' && raw.version > FORMAT)
      fail(
        '',
        `This layout uses format ${raw.version} from a newer Trestle. This version reads format ${FORMAT}.`,
      )
    fail('layout.version', `must be ${FORMAT}, not ${shown(raw.version)}.`)
  }
  const { min, max } = LIMITS.board
  const board = {
    width: number(raw.width, 'layout.width', min, max, true),
    depth: number(raw.depth, 'layout.depth', min, max, true),
  }
  const budget = { cells: 0 }
  const { network: net, graph } = network(raw.network, 'layout.network', board)
  const layout: Layout = {
    version: FORMAT,
    name: text(raw.name, 'layout.name', LIMITS.name),
    land: choice(raw.land, 'layout.land', LANDS),
    seed: number(raw.seed, 'layout.seed', -SEED, SEED, true),
    width: board.width,
    depth: board.depth,
    network: net,
    trains: trains(raw.trains, 'layout.trains', graph),
    pieces: pieces(raw.pieces, 'layout.pieces', board),
    strokes: strokes(raw.strokes, 'layout.strokes', board, budget),
  }
  if (Object.hasOwn(raw, 'lanes')) layout.lanes = lanes(raw.lanes, 'layout.lanes', board, budget)
  return layout
}

/** Strictly read layout JSON from a file, clipboard or storage. Throws LayoutError. */
export function parseLayout(json: string): Layout {
  if (typeof json !== 'string') fail('', 'A layout must be read from text.')
  if (json.length > LIMITS.text)
    fail(
      '',
      `The layout file is ${(json.length / 2 ** 20).toFixed(1)} MB; the limit is ${LIMITS.text / 2 ** 20} MB.`,
    )
  if (!json.trim()) fail('', 'The layout file is empty.')
  checkDepth(json)
  let value: unknown
  try {
    value = JSON.parse(json)
  } catch (error) {
    fail('', `The layout file is not valid JSON (${(error as Error).message}).`)
  }
  return validateLayout(value)
}

/** Compact JSON that parseLayout accepts. Refuses to write a layout it could not read back. */
export function encodeLayout(layout: Layout): string {
  let json: string
  try {
    json = JSON.stringify(layout)
  } catch (error) {
    fail('', `The layout cannot be written as JSON (${(error as Error).message}).`)
  }
  if (typeof json !== 'string') fail('', 'The layout cannot be written as JSON.')
  parseLayout(json)
  return json
}
