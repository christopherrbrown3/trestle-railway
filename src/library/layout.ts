import { SCENERY } from '../editor/scenery.ts'
import { offered, preview as PREVIEW } from '../preview.ts'
import { Span } from '../rail/geometry.ts'
import { RailGraph } from '../rail/graph.ts'
import { canPlaceTrain, occupancy } from '../rail/index.ts'
import {
  BRIDGE_STYLES,
  type BridgeStyle,
  type Cursor,
  GAUGES,
  type Gauge,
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
  LANDS,
  type Landscape,
  type Layout,
  objects,
  type Placement,
  type Stroke,
} from '../world/types.ts'

/** The newest layout format this build reads. Writing stamps the lowest format that holds a layout. */
export const FORMAT = 2
export type Format = Layout['version']

const frozen = <T>(list: readonly T[]): readonly T[] => Object.freeze([...list])

/**
 * Everything Trestle 1.0.0 to 1.1.2 knows. A layout that uses nothing else is written as format 1,
 * byte for byte as those versions write it, so they can still open it. Never edit this list.
 */
export const FORMAT_1 = Object.freeze({
  lands: frozen<Landscape>(['alpine', 'plain', 'winter']),
  vehicles: frozen<Vehicle>(['electric', 'diesel', 'coach', 'boxcar', 'flatbed']),
  kinds: frozen<Kind>([
    'pine',
    'larch',
    'birch',
    'boulder',
    'shrub',
    'station',
    'platform',
    'chalet',
    'church',
    'inn',
    'shed',
    'bench',
    'traveler',
    'luggage',
    'lamp',
    'fence',
    'van',
  ]),
  structures: frozen<Structure>(['ground', 'bridge', 'tunnel']),
})
const OLD = {
  lands: new Set<string>(FORMAT_1.lands),
  vehicles: new Set<string>(FORMAT_1.vehicles),
  kinds: new Set<string>(FORMAT_1.kinds),
  structures: new Set<string>(FORMAT_1.structures),
}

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

const LAND_IDS = Object.keys(LANDS) as Landscape[]
const GAUGE_IDS = Object.keys(GAUGES) as Gauge[]
const STRUCTURES: readonly Structure[] = ['ground', 'bridge', 'tunnel']
const STYLES = Object.keys(BRIDGE_STYLES) as BridgeStyle[]
const VEHICLES = Object.keys(STOCK) as Vehicle[]
const ready = (vehicle: Vehicle) => STOCK[vehicle].ready
const TOP_SPEED = Math.max(...Object.values(STOCK).map((v) => v.maxSpeed))
const SEED = 2 ** 32

/**
 * Cumulative rendering work for one board. Weights come from the vertex counts
 * the village generator emits for one of each kind (a station is about 54,000
 * vertices). Trees, shrubs and boulders are instanced and only count toward
 * LIMITS.pieces. Track length is weighted by the structure generated under it.
 */
export const RENDER_BUDGET = {
  /** Station equivalents of generated buildings and props. */
  buildings: 80,
  /** Vehicles across every train. */
  vehicles: 64,
  /** Metres of track after structure weighting. */
  track: 8000,
} as const

/** Station equivalents per piece. Unlisted kinds are instanced and free here. */
export const PIECE_COST: Readonly<Partial<Record<Kind, number>>> = {
  station: 1,
  church: 0.55,
  inn: 0.55,
  chalet: 0.32,
  shed: 0.145,
  van: 0.12,
  traveler: 0.035,
  lamp: 0.02,
  platform: 0.02,
  bench: 0.011,
  luggage: 0.011,
  fence: 0.011,
  // Vertices measured on the Appalachian models. All but the tipple count their middle and far levels.
  depot: 53891 / 54000,
  tipple: 18384 / 54000,
  chapel: 17864 / 54000,
  store: 22873 / 54000,
  camphouse: 11790 / 54000,
  tank: 7990 / 54000,
  signal: 1538 / 54000,
  mailcart: 804 / 54000,
  crossbuck: 393 / 54000,
}

/**
 * What a piece counts in a saved layout. A kind whose model grew keeps the weight it was saved
 * under, so a board that was full then still opens. A new weight goes in PIECE_COST, and the
 * lowest one it ever had stays here.
 */
const SAVED_COST: typeof PIECE_COST = {
  ...PIECE_COST,
  depot: 52192 / 54000,
  store: 18767 / 54000,
  camphouse: 11080 / 54000,
}

/** Viaducts generate arches, piers and voussoirs; tunnels a lining and portals. */
export const STRUCTURE_COST: Readonly<Record<Structure, number>> = { ground: 1, tunnel: 2, bridge: 4 }

/** Weighted metres for each metre of bridge, by style. */
export const BRIDGE_COST: Readonly<Record<BridgeStyle, number>> = {
  arch: 4,
  steel: 4, // 215.43 vertices/m at 25 m high, against 236.91 for the arch.
  timber: 6, // 220.16 vertices/m at 12 m high seen from afar, and 125,000 more for the bays close by.
}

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

/** "a", "a or b", "a, b or c". */
function either(words: readonly string[]) {
  return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} or ${words.at(-1)}`
}

/** The format a file declares, and whether this build offers ids that are not ready. */
type Reading = { version: Format; preview: boolean }

function readVersion(value: unknown): Format {
  if (value === 1 || value === 2) return value
  if (typeof value === 'number' && value > FORMAT)
    fail(
      '',
      `This layout uses format ${value} from a newer Trestle. This version reads format ${FORMAT}.`,
    )
  fail('layout.version', `must be 1 or 2, not ${shown(value)}.`)
}

/** The one readiness check. Production builds refuse anything that is not ready. */
function available(value: string, path: string, read: Reading, ready: boolean) {
  if (!read.preview && !ready)
    fail(path, `${shown(value)} is not available in this version of Trestle.`)
}

/** A field that format 1 does not have. */
function newer(path: string, read: Reading) {
  if (read.version === 1) fail(path, 'needs format 2.')
}

/**
 * A word from the vocabulary of the declared format. A format 1 file is held to exactly what
 * 1.1.2 accepts, and its messages list only those words.
 */
function term<T extends string>(
  value: unknown,
  path: string,
  read: Reading,
  all: readonly T[],
  older: readonly T[],
  ready: (id: T) => boolean,
): T {
  if (typeof value === 'string' && all.includes(value as T)) {
    if (read.version === 1 && !older.includes(value as T))
      fail(path, `${shown(value)} needs format 2.`)
    available(value, path, read, ready(value as T))
  }
  return choice(value, path, read.version === 1 ? older : offered(all, ready, read.preview))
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

type Nodes = Map<string, RailNode>

/** Shape and references only. Geometry is built after the render budget passes. */
function network(
  value: unknown,
  path: string,
  board: Board,
  read: Reading,
): { network: Network; byId: Nodes } {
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
    const t = record(entry, at, ['id', 'a', 'b', 'structure'], ['c1', 'c2', 'style'])
    const id = text(t.id, `${at}.id`, LIMITS.id)
    if (byTrack.has(id)) fail(`${at}.id`, `repeats the ID ${shown(id)}.`)
    const ends = (['a', 'b'] as const).map((key) => {
      const ref = text(t[key], `${at}.${key}`, LIMITS.id)
      if (!byId.has(ref)) fail(`${at}.${key}`, `refers to a missing node ${shown(ref)}.`)
      return ref
    })
    if (Object.hasOwn(t, 'c1') !== Object.hasOwn(t, 'c2'))
      fail(at, 'needs both control points c1 and c2 for a curve, or neither for a straight.')
    const [a, b] = ends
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
    if (Object.hasOwn(t, 'style')) {
      newer(`${at}.style`, read)
      track.style = term(t.style, `${at}.style`, read, STYLES, [], (s) => BRIDGE_STYLES[s].ready)
      if (track.structure !== 'bridge')
        fail(`${at}.style`, `is only for bridges, not ${track.structure} track.`)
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
  return { network: { nodes, tracks, switches }, byId }
}

function railGraph(net: Network, byId: Nodes, path: string): RailGraph {
  net.tracks.forEach((track, i) => {
    try {
      new Span(track, byId.get(track.a) as RailNode, byId.get(track.b) as RailNode)
    } catch (error) {
      fail(`${path}.tracks[${i}]`, `cannot be laid: ${rangeMessage(error)}`)
    }
  })
  try {
    return new RailGraph(net)
  } catch (error) {
    fail(path, `is not a working track plan: ${rangeMessage(error)}`)
  }
}

/** A train is placed by its leading locomotive, and each tender runs directly behind its engine. */
function consist(vehicles: readonly Vehicle[], path: string, read: Reading) {
  if (STOCK[vehicles[0]].role !== 'locomotive') {
    const fleet = read.version === 1 ? FORMAT_1.vehicles : offered(VEHICLES, ready, read.preview)
    const leads = fleet.filter((v) => STOCK[v].role === 'locomotive')
    fail(
      `${path}[0]`,
      `must be a locomotive (${either(leads)}), not ${shown(vehicles[0])}. A train is placed by its leading locomotive.`,
    )
  }
  vehicles.forEach((vehicle, j) => {
    const { role, tender } = STOCK[vehicle]
    if (tender && vehicles[j + 1] !== tender)
      fail(
        `${path}[${j}]`,
        `${shown(vehicle)} must be followed directly by its tender ${shown(tender)}.`,
      )
    if (role === 'tender' && STOCK[vehicles[j - 1]]?.tender !== vehicle) {
      const engine = VEHICLES.find((v) => STOCK[v].tender === vehicle)
      fail(
        `${path}[${j}]`,
        `${shown(vehicle)} must run directly behind its engine${engine ? ` ${shown(engine)}` : ''}.`,
      )
    }
  })
}

function trains(value: unknown, path: string, net: Network, read: Reading): Train[] {
  const result: Train[] = []
  const ids = new Set<string>()
  const trackIds = new Set(net.tracks.map((t) => t.id))
  const trackCount = net.tracks.length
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
      term(v, `${at}.vehicles[${j}]`, read, VEHICLES, FORMAT_1.vehicles, ready),
    )
    consist(vehicles, `${at}.vehicles`, read)
    const color = t.color
    if (typeof color !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(color))
      fail(`${at}.color`, `must be a colour like "#b72724", not ${shown(color)}.`)
    const c = record(t.cursor, `${at}.cursor`, ['track', 's', 'dir'])
    const track = text(c.track, `${at}.cursor.track`, LIMITS.id)
    if (!trackIds.has(track)) fail(`${at}.cursor.track`, `refers to a missing track ${shown(track)}.`)
    const cursor: Cursor = {
      track,
      s: number(c.s, `${at}.cursor.s`, 0, Number.MAX_VALUE),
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
    result.push(train)
  })
  return result
}

function placeTrains(trains: Train[], path: string, graph: RailGraph) {
  trains.forEach((train, i) => {
    const at = `${path}[${i}]`
    number(train.cursor.s, `${at}.cursor.s`, 0, graph.length(train.cursor.track))
    try {
      occupancy(graph, train)
    } catch (error) {
      fail(at, `does not fit on the track: ${rangeMessage(error)}`)
    }
  })
  trains.forEach((train, i) => {
    if (!canPlaceTrain(graph, train, trains)) fail(`${path}[${i}]`, 'overlaps another train.')
  })
}

function pieces(value: unknown, path: string, board: Board, read: Reading): Placement[] {
  const ids = new Set<string>()
  return list(value, path, LIMITS.pieces).map((entry, i) => {
    const at = `${path}[${i}]`
    const p = record(entry, at, ['id', 'kind', 'x', 'z', 'yaw', 'scale', 'lift', 'seed'])
    const id = text(p.id, `${at}.id`, LIMITS.id)
    unique(ids, id, `${at}.id`)
    const kind: Kind = term(
      p.kind,
      `${at}.kind`,
      read,
      objects,
      FORMAT_1.kinds,
      (k) => SCENERY[k].ready,
    )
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

/** The gauge field, which only format 2 has. Absent means metre. */
function gauge(raw: Fields, read: Reading): { gauge?: Gauge } {
  if (!Object.hasOwn(raw, 'gauge')) return {}
  newer('layout.gauge', read)
  return { gauge: term(raw.gauge, 'layout.gauge', read, GAUGE_IDS, [], (g) => GAUGES[g].ready) }
}

/**
 * Check an already decoded value and return a fresh copy containing only layout fields, with the
 * format it declares. `preview` is the build's flag. Tests pass false to read as production does.
 */
export function validateLayout(value: unknown, preview: boolean = PREVIEW): Layout {
  const raw = record(
    value,
    'layout',
    ['version', 'name', 'land', 'seed', 'width', 'depth', 'network', 'trains', 'pieces', 'strokes'],
    ['lanes', 'gauge'],
  )
  const read: Reading = { version: readVersion(raw.version), preview }
  const { min, max } = LIMITS.board
  const board = {
    width: number(raw.width, 'layout.width', min, max, true),
    depth: number(raw.depth, 'layout.depth', min, max, true),
  }
  const budget = { cells: 0 }
  const { network: net, byId } = network(raw.network, 'layout.network', board, read)
  const layout: Layout = {
    version: read.version,
    name: text(raw.name, 'layout.name', LIMITS.name),
    land: term(raw.land, 'layout.land', read, LAND_IDS, FORMAT_1.lands, (l) => LANDS[l].ready),
    ...gauge(raw, read),
    seed: number(raw.seed, 'layout.seed', -SEED, SEED, true),
    width: board.width,
    depth: board.depth,
    network: net,
    trains: trains(raw.trains, 'layout.trains', net, read),
    pieces: pieces(raw.pieces, 'layout.pieces', board, read),
    strokes: strokes(raw.strokes, 'layout.strokes', board, budget),
  }
  if (Object.hasOwn(raw, 'lanes')) layout.lanes = lanes(raw.lanes, 'layout.lanes', board, budget)
  // Count rendering work before building any track geometry or placing trains.
  renderBudget(layout, byId, SAVED_COST)
  placeTrains(layout.trains, 'layout.trains', railGraph(net, byId, 'layout.network'))
  return layout
}

/** Strictly read layout JSON from a file, clipboard or storage. Throws LayoutError. */
export function parseLayout(json: string, preview: boolean = PREVIEW): Layout {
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
  return validateLayout(value, preview)
}

/**
 * 2 when the layout uses any field or value that format 1 lacks, otherwise 1. Writing the lowest
 * format keeps every layout that uses nothing new readable by Trestle 1.0.0 to 1.1.2.
 */
export function formatFor(layout: Layout): Format {
  const some = <T>(items: unknown, test: (item: T) => boolean) =>
    Array.isArray(items) &&
    items.some((item) => item !== null && typeof item === 'object' && test(item))
  const newer =
    layout.gauge !== undefined ||
    !OLD.lands.has(layout.land) ||
    some<Track>(
      layout.network?.tracks,
      (t) => t.style !== undefined || !OLD.structures.has(t.structure),
    ) ||
    some<Train>(
      layout.trains,
      (t) => Array.isArray(t.vehicles) && t.vehicles.some((v) => !OLD.vehicles.has(v)),
    ) ||
    some<Placement>(layout.pieces, (p) => !OLD.kinds.has(p.kind))
  return newer ? 2 : 1
}

/** Compact JSON that parseLayout accepts. Refuses to write a layout it could not read back. */
export function encodeLayout(layout: Layout): string {
  let json: string
  try {
    // The version keeps its place, so a format 1 layout is written exactly as 1.1.2 wrote it.
    json = JSON.stringify(
      layout !== null && typeof layout === 'object'
        ? { ...layout, version: formatFor(layout) }
        : layout,
    )
  } catch (error) {
    fail('', `The layout cannot be written as JSON (${(error as Error).message}).`)
  }
  if (typeof json !== 'string') fail('', 'The layout cannot be written as JSON.')
  parseLayout(json)
  return json
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)
}

/**
 * Arc length without building a span: the mean of chord and control polygon
 * (Gravesen) is within a few percent for track-like cubics.
 */
function estimateLength(track: Track, a: Point, b: Point) {
  const chord = distance(a, b)
  if (!track.c1 || !track.c2) return chord
  return (chord + distance(a, track.c1) + distance(track.c1, track.c2) + distance(track.c2, b)) / 2
}

const amount = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

function renderBudget(
  layout: Layout,
  nodes: { get(id: string): Point | undefined },
  cost = PIECE_COST,
) {
  const { trains, pieces, network } = layout
  if (!Array.isArray(trains) || !Array.isArray(pieces) || !Array.isArray(network?.tracks))
    fail('layout', 'is not a complete layout.')
  if (trains.length > LIMITS.trains)
    fail('layout.trains', `has ${trains.length} entries; the limit is ${LIMITS.trains}.`)
  let vehicles = 0
  for (let i = 0; i < trains.length; i++) {
    vehicles += trains[i].vehicles.length
    if (vehicles > RENDER_BUDGET.vehicles)
      fail(
        `layout.trains[${i}].vehicles`,
        `brings the layout to ${vehicles} vehicles; the limit across all trains is ${RENDER_BUDGET.vehicles}.`,
      )
  }
  if (pieces.length > LIMITS.pieces)
    fail('layout.pieces', `has ${pieces.length} entries; the limit is ${LIMITS.pieces}.`)
  let buildings = 0
  for (let i = 0; i < pieces.length; i++) {
    const kind = pieces[i].kind
    buildings += Object.hasOwn(cost, kind) ? (cost[kind] as number) : 0
    // Allow for rounding in the weights before declaring the board full.
    if (buildings > RENDER_BUDGET.buildings + 1e-9)
      fail(
        `layout.pieces[${i}]`,
        `brings buildings and props to ${amount(buildings)} station equivalents; the limit is ${RENDER_BUDGET.buildings}. Trees, shrubs and boulders do not count.`,
      )
  }
  const tracks = network.tracks
  if (tracks.length > LIMITS.tracks)
    fail('layout.network.tracks', `has ${tracks.length} entries; the limit is ${LIMITS.tracks}.`)
  let metres = 0
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i]
    const a = nodes.get(track.a)
    const b = nodes.get(track.b)
    if (!a || !b) fail(`layout.network.tracks[${i}]`, 'refers to a missing node.')
    const length = estimateLength(track, a, b)
    if (!Number.isFinite(length)) fail(`layout.network.tracks[${i}]`, 'has invalid coordinates.')
    const weight =
      track.structure === 'bridge'
        ? BRIDGE_COST[track.style ?? 'arch']
        : STRUCTURE_COST[track.structure]
    metres += length * (weight ?? 1)
    if (metres > RENDER_BUDGET.track)
      fail(
        `layout.network.tracks[${i}]`,
        `brings track to ${Math.round(metres)} weighted metres; the limit is ${RENDER_BUDGET.track} (bridges count ${STRUCTURE_COST.bridge}×, tunnels ${STRUCTURE_COST.tunnel}×).`,
      )
  }
}

/**
 * Throws LayoutError when a layout would generate more geometry than one board
 * allows. Call it before applying an edit; it allocates one node index and
 * stops at the first entry over the limit.
 */
export function assertRenderBudget(layout: Layout): void {
  const nodes = layout?.network?.nodes
  if (!Array.isArray(nodes)) fail('layout', 'is not a complete layout.')
  if (nodes.length > LIMITS.nodes)
    fail('layout.network.nodes', `has ${nodes.length} entries; the limit is ${LIMITS.nodes}.`)
  const index = new Map<string, Point>()
  for (const node of nodes) index.set(node.id, node)
  renderBudget(layout, index)
}

const built = ({ pieces }: Layout) =>
  pieces.reduce((sum, { kind }) => sum + (PIECE_COST[kind] ?? 0), 0)

/**
 * Throws LayoutError when an edit adds buildings or props past today's limit. A board saved
 * under lighter weights may already be past it. It can still be changed and cleared.
 */
export function assertAdditions(before: Layout, after: Layout): void {
  if (built(after) > built(before) + 1e-9) assertRenderBudget(after)
}
