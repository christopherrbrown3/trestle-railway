import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { Session } from '../src/editor/session.ts'
import {
  encodeLayout,
  FORMAT,
  FORMAT_1,
  formatFor,
  LayoutError,
  PREFIX,
  parseLayout,
  Shelf,
} from '../src/library/index.ts'
import {
  type Cursor,
  RailGraph,
  STOCK,
  stepTrains,
  type Train,
  trainPoses,
  type Vehicle,
} from '../src/rail/index.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { type Kind, type Layout, objects } from '../src/world/types.ts'
import { wintertal } from '../src/world/wintertal.ts'

// Format 2 carries the Appalachian expansion. Everything Trestle 1.0.0 to 1.1.2 saved must still
// open unchanged, and a layout that uses nothing new must still be written as format 1, so that
// those versions can open it. The fixtures were written by 1.1.2 itself (see fixtures/format1).

const fixture = (name: string) =>
  readFileSync(new URL(`./fixtures/format1/${name}`, import.meta.url), 'utf8')
const EXPORTS = ['lichtensee.json', 'wintertal.json', 'blank.json', 'built.json']

const NEW_VEHICLES = (Object.keys(STOCK) as Vehicle[]).filter((v) => !FORMAT_1.vehicles.includes(v))
const NEW_KINDS = objects.filter((k) => !FORMAT_1.kinds.includes(k))

function rejects(layout: unknown, pattern: RegExp, preview = true) {
  assert.throws(
    () => parseLayout(typeof layout === 'string' ? layout : JSON.stringify(layout), preview),
    (error: unknown) => {
      assert.ok(error instanceof LayoutError, `Expected LayoutError, got ${error}`)
      assert.match(error.message, pattern)
      return true
    },
  )
}

function train(id: string, vehicles: Vehicle[], cursor: Cursor): Train {
  return {
    id,
    name: id,
    vehicles,
    color: '#6f2a20',
    cursor,
    speed: 0,
    throttle: 0,
    direction: 1,
    brake: true,
    lights: true,
  }
}

/** A long straight on a wide board, with room for several trains. */
function yard(trains: Vehicle[][] = []): Layout {
  const layout: Layout = { ...emptyLayout('Yard'), width: 1024, depth: 400 }
  layout.network = {
    nodes: [
      { id: 'w', x: -500, y: 5.51, z: 0 },
      { id: 'e', x: 500, y: 5.51, z: 0 },
    ],
    tracks: [{ id: 'main', a: 'w', b: 'e', structure: 'ground' }],
    switches: {},
  }
  layout.trains = trains.map((vehicles, i) =>
    train(`t${i}`, vehicles, { track: 'main', s: 120 + 130 * i, dir: 1 }),
  )
  return layout
}

function piece(kind: Kind, i: number) {
  return { id: `p${i}`, kind, x: -400 + 25 * i, z: 80, yaw: 0, scale: 1, lift: 0, seed: i }
}

/** Gauge, all three bridge styles, every new vehicle and every new kind on Appalachian land. */
function sample(): Layout {
  const layout = yard([
    ['northern', 'northerntender', 'daycoach', 'observation'],
    ['widecab', 'hopper', 'emptyhopper'],
  ])
  Object.assign(layout, { version: 2, land: 'appalachian', gauge: 'standard', name: 'Format 2' })
  ;(['arch', 'steel', 'timber'] as const).forEach((style, i) => {
    const z = -60 - 40 * i
    layout.network.nodes.push(
      { id: `${style}-w`, x: -100, y: 30, z },
      { id: `${style}-e`, x: 100, y: 30, z },
    )
    layout.network.tracks.push({
      id: style,
      a: `${style}-w`,
      b: `${style}-e`,
      structure: 'bridge',
      style,
    })
  })
  layout.pieces = NEW_KINDS.map(piece)
  return layout
}

test('every layout that 1.1.2 exported opens and is written again byte for byte as format 1', () => {
  for (const name of EXPORTS) {
    const text = fixture(name)
    assert.ok(text.startsWith('{"version":1,'), name)
    // Production builds read them exactly as dev builds do.
    for (const preview of [true, false]) {
      const layout = parseLayout(text, preview)
      assert.equal(layout.version, 1, name)
      assert.equal(formatFor(layout), 1, name)
      assert.equal(encodeLayout(layout), text, name)
    }
  }
})

test('the built fixture has curves, switches, diamonds, a lane, a level site and a moving train', () => {
  const layout = parseLayout(fixture('built.json'))
  const graph = new RailGraph(layout.network)
  const { nodes, tracks, switches } = layout.network
  assert.ok(tracks.filter((t) => t.c1).length >= 4, 'curves')
  assert.ok(Object.keys(switches).length >= 2, 'switches set')
  assert.ok(nodes.filter((n) => graph.branches(n.id).length > 1).length >= 3, 'junctions')
  assert.ok(nodes.filter((n) => graph.isJunction(n.id) && !graph.branches(n.id).length).length >= 2)
  assert.equal(layout.lanes?.length, 1)
  assert.ok(
    layout.strokes.some((s) => s.target !== undefined),
    'a flatten stroke',
  )
  const [moving] = layout.trains
  assert.ok(moving.speed > 0 && moving.route, 'a moving train with its saved route')
  // It runs on exactly as it would have in 1.1.2: the saved route decides its path.
  const again = parseLayout(encodeLayout(layout))
  const twin = new RailGraph(again.network)
  stepTrains(graph, layout.trains, 30)
  stepTrains(twin, again.trains, 30)
  assert.deepEqual(again.trains, layout.trains)
  assert.deepEqual(trainPoses(twin, again.trains[0]), trainPoses(graph, layout.trains[0]))
})

/** In-memory Web Storage, enough for the shelf. */
class MemoryStorage implements Storage {
  readonly data = new Map<string, string>()
  get length() {
    return this.data.size
  }
  key(index: number) {
    return [...this.data.keys()][index] ?? null
  }
  getItem(key: string) {
    return this.data.get(key) ?? null
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value))
  }
  removeItem(key: string) {
    this.data.delete(key)
  }
  clear() {
    this.data.clear()
  }
  [name: string]: unknown
}

test('a shelf record that 1.1.2 saved lists, opens and saves again with the same format 1 body', () => {
  const record = fixture('shelf-record.txt')
  const cut = record.indexOf('\n')
  const header = JSON.parse(record.slice(0, cut))
  const body = record.slice(cut + 1)
  assert.deepEqual(Object.keys(header), ['format', 'version', 'id', 'name', 'updated', 'size'])
  assert.equal(header.format, 'trestle-shelf')
  assert.equal(header.version, 1)
  const storage = new MemoryStorage()
  storage.setItem(PREFIX + header.id, record)
  const shelf = new Shelf(storage)
  assert.deepEqual(shelf.list(), [{ id: header.id, name: header.name, updated: header.updated }])
  const layout = shelf.open(header.id)
  assert.deepEqual(layout, parseLayout(body, false))
  shelf.save(layout, header.id)
  const saved = storage.getItem(PREFIX + header.id) ?? ''
  const after = JSON.parse(saved.slice(0, saved.indexOf('\n')))
  assert.equal(saved.slice(saved.indexOf('\n') + 1), body)
  assert.deepEqual({ ...after, updated: header.updated }, header)
})

test('built-in layouts that use nothing new are written exactly as 1.1.2 wrote them', () => {
  for (const layout of [lichtensee(), wintertal(), emptyLayout(), emptyLayout('Ünïcode 🚂')]) {
    assert.equal(formatFor(layout), 1)
    assert.equal(encodeLayout(layout), JSON.stringify(layout), layout.name)
  }
  // A layout marked format 2 that uses nothing new is still written as format 1.
  const marked: Layout = { ...emptyLayout(), version: 2 }
  assert.equal(encodeLayout(marked), JSON.stringify(emptyLayout()))
  assert.equal(marked.version, 2, 'encoding never changes the working layout')
  assert.equal(parseLayout(JSON.stringify(marked)).version, 2, 'reading keeps the version read')
})

test('each new field or id on its own makes a layout format 2', () => {
  const changes: [string, (layout: Layout) => void][] = [
    ['gauge metre', (l) => Object.assign(l, { gauge: 'metre' })],
    ['gauge standard', (l) => Object.assign(l, { gauge: 'standard' })],
    ['Appalachian land', (l) => Object.assign(l, { land: 'appalachian' })],
    [
      'an explicit arch',
      (l) => Object.assign(l.network.tracks[0], { structure: 'bridge', style: 'arch' }),
    ],
    ...NEW_VEHICLES.filter((v) => STOCK[v].role !== 'tender').map(
      (v): [string, (layout: Layout) => void] => [
        v,
        (l) => {
          const tender = STOCK[v].tender
          l.trains[0].vehicles = ['diesel', v, ...(tender ? [tender] : [])]
        },
      ],
    ),
    ['northerntender', (l) => (l.trains[0].vehicles = ['northern', 'northerntender'])],
    ...NEW_KINDS.map((kind): [string, (layout: Layout) => void] => [
      kind,
      (l) => l.pieces.push(piece(kind, 0)),
    ]),
  ]
  assert.equal(changes.length, 4 + NEW_VEHICLES.length + NEW_KINDS.length)
  for (const [what, change] of changes) {
    const layout = yard([['diesel', 'coach']])
    assert.equal(formatFor(layout), 1)
    change(layout)
    assert.equal(formatFor(layout), 2, what)
    const text = encodeLayout(layout)
    assert.ok(text.startsWith('{"version":2,'), what)
    assert.equal(layout.version, 1, `${what}: encoding never changes the working layout`)
    assert.equal(parseLayout(text).version, 2, what)
  }
})

test('a format 2 layout with a gauge, styles and every new vehicle and kind round-trips', () => {
  const layout = sample()
  const text = encodeLayout(layout)
  assert.ok(text.startsWith('{"version":2,'))
  const read = parseLayout(text)
  assert.deepEqual(read, layout)
  // Read back, the gauge sits beside the land, and writing it again changes nothing.
  const canonical = encodeLayout(read)
  assert.ok(
    canonical.startsWith('{"version":2,"name":"Format 2","land":"appalachian","gauge":"standard",'),
  )
  assert.equal(encodeLayout(parseLayout(canonical)), canonical)
  for (const v of NEW_VEHICLES)
    assert.ok(
      read.trains.some((t) => t.vehicles.includes(v)),
      v,
    )
  assert.deepEqual(
    read.pieces.map((p) => p.kind),
    NEW_KINDS,
  )
  assert.deepEqual(
    read.network.tracks.filter((t) => t.structure === 'bridge').map((t) => t.style),
    ['arch', 'steel', 'timber'],
  )
  // A bridge with no style is an arch, and stays without one.
  const plain = yard()
  plain.network.tracks[0].structure = 'bridge'
  assert.equal(Object.hasOwn(parseLayout(encodeLayout(plain)).network.tracks[0], 'style'), false)
})

test('refusals name the field: format 1 with new ids, tenders out of place, styles off bridges', () => {
  const v1 = (change: (layout: Layout) => void) => {
    const layout = yard([['diesel', 'coach']])
    change(layout)
    return layout
  }
  rejects(
    v1((l) => (l.trains[0].vehicles = ['northern', 'northerntender'])),
    /^layout\.trains\[0\]\.vehicles\[0\] "northern" needs format 2\.$/,
  )
  rejects(
    v1((l) => (l.trains[0].vehicles = ['diesel', 'daycoach'])),
    /^layout\.trains\[0\]\.vehicles\[1\] "daycoach" needs format 2\.$/,
  )
  rejects(
    v1((l) => Object.assign(l, { land: 'appalachian' })),
    /^layout\.land "appalachian" needs format 2\.$/,
  )
  rejects(
    v1((l) => Object.assign(l, { gauge: 'metre' })),
    /^layout\.gauge needs format 2\.$/,
  )
  rejects(
    v1((l) => Object.assign(l.network.tracks[0], { structure: 'bridge', style: 'arch' })),
    /^layout\.network\.tracks\[0\]\.style needs format 2\.$/,
  )
  rejects(
    v1((l) => l.pieces.push(piece('oak', 0))),
    /^layout\.pieces\[0\]\.kind "oak" needs format 2\.$/,
  )
  // A format 1 file is held to exactly what 1.1.2 reads, with 1.1.2's own lists of choices.
  rejects(
    v1((l) => Object.assign(l, { land: 'lunar' })),
    /^layout\.land must be one of alpine, plain, winter, not "lunar"\.$/,
  )
  rejects(
    v1((l) => (l.trains[0].vehicles = ['diesel', 'tram' as Vehicle])),
    /vehicles\[1\] must be one of electric, diesel, coach, boxcar, flatbed, not "tram"\.$/,
  )

  const v2 = (change: (layout: Layout) => void) => {
    const layout = sample()
    change(layout)
    return layout
  }
  rejects(
    v2((l) => (l.trains[1].vehicles = ['widecab', 'northerntender'])),
    /^layout\.trains\[1\]\.vehicles\[1\] "northerntender" must run directly behind its engine "northern"\.$/,
  )
  rejects(
    v2((l) => (l.trains[0].vehicles = ['northern', 'daycoach'])),
    /^layout\.trains\[0\]\.vehicles\[0\] "northern" must be followed directly by its tender "northerntender"\.$/,
  )
  rejects(
    v2((l) => (l.trains[1].vehicles = ['widecab', 'hopper', 'northern'])),
    /^layout\.trains\[1\]\.vehicles\[2\] "northern" must be followed directly by its tender/,
  )
  rejects(
    v2((l) => (l.trains[0].vehicles = ['northerntender', 'northern'])),
    /^layout\.trains\[0\]\.vehicles\[0\] must be a locomotive \(electric, diesel, northern or widecab\), not "northerntender"\./,
  )
  rejects(
    v2((l) => Object.assign(l.network.tracks[0], { style: 'steel' })),
    /^layout\.network\.tracks\[0\]\.style is only for bridges, not ground track\.$/,
  )
  rejects(
    v2((l) => Object.assign(l.network.tracks[1], { structure: 'tunnel' })),
    /^layout\.network\.tracks\[1\]\.style is only for bridges, not tunnel track\.$/,
  )
  rejects(
    v2((l) => Object.assign(l.network.tracks[2], { style: 'rope' })),
    /^layout\.network\.tracks\[2\]\.style must be one of arch, steel, timber, not "rope"\.$/,
  )
  rejects(
    v2((l) => Object.assign(l, { gauge: 'narrow' })),
    /^layout\.gauge must be one of metre, standard, not "narrow"\.$/,
  )
  rejects(
    v2((l) => Object.assign(l, { version: FORMAT + 1 })),
    /^This layout uses format 3 from a newer Trestle\. This version reads format 2\.$/,
  )
})

/** The point of least plan radius on any track, from the change of heading over two metres. */
function tightest(layout: Layout) {
  const graph = new RailGraph(layout.network)
  const heading = (track: string, s: number) => {
    const { x, z } = graph.sample({ track, s, dir: 1 }).tangent
    return Math.atan2(z, x)
  }
  let best = { track: '', s: 0, radius: Infinity }
  for (const { id } of layout.network.tracks) {
    for (let s = 1; s + 1 <= graph.length(id); s++) {
      const turn = Math.abs(
        Math.atan2(
          Math.sin(heading(id, s + 1) - heading(id, s - 1)),
          Math.cos(heading(id, s + 1) - heading(id, s - 1)),
        ),
      )
      const radius = 2 / Math.max(turn, 1e-9)
      if (radius < best.radius) best = { track: id, s, radius }
    }
  }
  return best
}

test('every train runs on either gauge, overhang and all, and nothing checks a gauge', () => {
  const leads = (Object.keys(STOCK) as Vehicle[]).filter((v) => STOCK[v].role === 'locomotive')
  const cars = (Object.keys(STOCK) as Vehicle[]).filter((v) => STOCK[v].role === 'car')
  for (const gauge of [undefined, 'metre', 'standard'] as const) {
    for (const lead of leads) {
      const head: Vehicle[] = [lead, ...(STOCK[lead].tender ? [STOCK[lead].tender] : [])]
      const layout = yard([
        [...head, ...cars.slice(0, 4)],
        [...head, ...cars.slice(4)],
      ])
      if (gauge) layout.gauge = gauge
      assert.deepEqual(parseLayout(encodeLayout(layout)).trains, layout.trains, `${lead} ${gauge}`)
    }
  }
  // A Swiss train on a standard-gauge board.
  const swiss = yard([['electric', 'coach', 'coach']])
  swiss.gauge = 'standard'
  assert.equal(parseLayout(encodeLayout(swiss)).gauge, 'standard')
  // The Northern and its train on Lichtensee's tightest curve, which is far below its 45 m.
  const board = lichtensee()
  const curve = tightest(board)
  assert.ok(curve.radius < (STOCK.northern.curve ?? 0), `${curve.radius} m`)
  board.trains = [
    train('steam', ['northern', 'northerntender', 'daycoach'], {
      track: curve.track,
      s: curve.s,
      dir: 1,
    }),
  ]
  const read = parseLayout(encodeLayout(board))
  assert.equal(read.version, 2)
  assert.deepEqual(read.trains[0].vehicles, ['northern', 'northerntender', 'daycoach'])
})

test('an edit that adds anything new makes the working layout format 2, and undo returns it to 1', async () => {
  const host = {
    layout: yard() as Layout,
    async apply(layout: Layout) {
      this.layout = layout
    },
  }
  const session = new Session(host)
  await session.edit((draft) => draft.pieces.push(piece('camphouse', 0)))
  assert.equal(host.layout.version, 2)
  await session.edit((draft) => draft.pieces.push(piece('pine', 1)))
  assert.equal(host.layout.version, 2)
  await session.undo()
  await session.undo()
  assert.equal(host.layout.version, 1)
  assert.equal(encodeLayout(host.layout), JSON.stringify(yard()))
})
