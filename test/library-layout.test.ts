import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeLayout, LayoutError, LIMITS, parseLayout } from '../src/library/index.ts'
import { RailGraph, STOCK, stepTrains, trainPoses, type Vehicle } from '../src/rail/index.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'

/** What a layout looks like after any JSON round trip: no undefined fields. */
const plain = (layout: Layout) => JSON.parse(JSON.stringify(layout)) as Layout

function landscape() {
  const layout = lichtensee()
  plantValley(layout, new Field(layout, new RailGraph(layout.network)))
  return layout
}

function rejects(layout: unknown, pattern: RegExp) {
  assert.throws(
    () => parseLayout(typeof layout === 'string' ? layout : JSON.stringify(layout)),
    (error: unknown) => {
      assert.ok(error instanceof LayoutError, `Expected LayoutError, got ${error}`)
      assert.match(error.message, pattern)
      return true
    },
  )
}

function edit(change: (layout: Layout) => void): Layout {
  const layout = plain(lichtensee())
  change(layout)
  return layout
}

test('the supplied Lichtensee, its planted valley and an empty board survive a round trip', () => {
  const full = landscape()
  assert.ok(full.pieces.length > 1500, `${full.pieces.length} plants`)
  for (const layout of [lichtensee(), full, emptyLayout(), emptyLayout('Ünïcode “board” 🚂')]) {
    const text = encodeLayout(layout)
    const read = parseLayout(text)
    assert.deepEqual(read, plain(layout))
    const canonical = encodeLayout(read)
    assert.equal(encodeLayout(parseLayout(canonical)), canonical)
  }
  // Optional curve fields are kept only where the original had control points.
  const read = parseLayout(encodeLayout(lichtensee()))
  assert.ok(read.network.tracks.find((t) => t.id === 'viaduct')?.c1)
  assert.equal(
    Object.hasOwn(read.network.tracks.find((t) => t.id === 'platform-road') ?? {}, 'c1'),
    false,
  )
  assert.equal(read.network.switches.home, 'platform-road')
})

test('encoding does not change the working layout', () => {
  const layout = lichtensee()
  const before = structuredClone(layout)
  encodeLayout(layout)
  assert.deepEqual(layout, before)
})

test('a moving train reopens with the same route and keeps running identically', () => {
  const layout = lichtensee()
  const graph = new RailGraph(layout.network)
  layout.trains[0].throttle = 0.8
  // Run across the station points and set the turnout behind the consist.
  stepTrains(graph, layout.trains, 40)
  const moving = layout.trains[0]
  assert.ok(moving.speed > 5)
  assert.ok(moving.route && moving.route.behind.length + moving.route.ahead.length > 0)

  const copy = parseLayout(encodeLayout(layout))
  assert.deepEqual(copy.trains, plain(layout).trains)
  const copyGraph = new RailGraph(copy.network)
  assert.deepEqual(trainPoses(copyGraph, copy.trains[0]), trainPoses(graph, moving))
  stepTrains(graph, layout.trains, 25)
  stepTrains(copyGraph, copy.trains, 25)
  assert.deepEqual(copy.trains, plain(layout).trains)
})

test('every rolling stock type and several trains can be saved behind a locomotive', () => {
  const vehicles = Object.keys(STOCK) as Vehicle[]
  const layout: Layout = { ...emptyLayout('Yard'), width: 1024 }
  layout.network = {
    nodes: [
      { id: 'w', x: -510, y: 5, z: 0 },
      { id: 'e', x: 510, y: 5, z: 0 },
    ],
    tracks: [{ id: 'main', a: 'w', b: 'e', structure: 'ground' }],
    switches: {},
  }
  // The cursor is the centre of the leading locomotive; each consist trails behind it. A
  // tender only ever runs directly behind its engine, so it travels with its engine here.
  const consists = vehicles
    .filter((v) => STOCK[v].role !== 'tender')
    .map((v): Vehicle[] => ['diesel', v, ...(STOCK[v].tender ? [STOCK[v].tender] : [])])
  layout.trains = consists.map((consist, i) => ({
    id: `t${i}`,
    name: consist[1],
    vehicles: consist,
    color: '#123abc',
    cursor: { track: 'main', s: 60 + 65 * i, dir: 1 as const },
    speed: 0,
    throttle: 0,
    direction: 1 as const,
    brake: true,
    lights: false,
  }))
  layout.trains.push({
    ...layout.trains[0],
    id: 'mixed',
    cursor: { track: 'main', s: 790, dir: -1 },
    vehicles,
  })
  assert.deepEqual(parseLayout(encodeLayout(layout)), { ...layout, version: 2 })
  // A wagon, coach or tender cannot lead: the rail contract places a train by its locomotive.
  for (const lead of ['coach', 'boxcar', 'flatbed', 'daycoach', 'northerntender'] as const) {
    layout.trains[0].vehicles = [lead, 'diesel']
    assert.throws(
      () => encodeLayout(layout),
      /trains\[0\]\.vehicles\[0\] must be a locomotive \(electric, diesel, northern or widecab\)/,
    )
  }
  // A format 1 layout names only the locomotives that Trestle 1.1.2 knows, as 1.1.2 does.
  layout.trains = [{ ...layout.trains[0], vehicles: ['coach', 'diesel'] }]
  assert.throws(
    () => encodeLayout(layout),
    /trains\[0\]\.vehicles\[0\] must be a locomotive \(electric or diesel\), not "coach"\. A train/,
  )
})

test('several thousand user pieces, brushes and lanes are accepted within the limits', () => {
  const layout = emptyLayout()
  for (let i = 0; i < 8000; i++) {
    layout.pieces.push({
      id: `p${i}`,
      kind: i % 3 ? 'pine' : 'boulder',
      x: (i % 300) - 150,
      z: Math.floor(i / 300) * 4 - 100,
      yaw: i % 7,
      scale: 1,
      lift: 0,
      seed: i,
    })
  }
  layout.strokes = [
    { x: 0, z: 0, radius: 30, delta: 4 },
    { x: 10, z: 10, radius: 8, target: 12, delta: 0 },
  ]
  layout.lanes = [
    {
      width: 3,
      points: [
        [-100, 0],
        [0, 50],
        [100, 0],
      ],
    },
  ]
  assert.deepEqual(parseLayout(encodeLayout(layout)), layout)
  layout.pieces.length = LIMITS.pieces + 1
  layout.pieces.fill(layout.pieces[0])
  assert.throws(() => encodeLayout(layout), /layout\.pieces has 20001 entries; the limit is 20000/)
})

test('unusable files are refused with a message that names the problem', () => {
  rejects('', /empty/)
  rejects('{"version": 1,', /not valid JSON/)
  rejects('[1,2]', /layout must be an object, not a list/)
  rejects(`${'['.repeat(40)}${']'.repeat(40)}`, /nests data more than 8 levels/)
  rejects(' '.repeat(LIMITS.text + 1), /limit is 8 MB/)
  rejects(
    edit((l) => Object.assign(l, { version: 3 })),
    /^This layout uses format 3 from a newer Trestle\. This version reads format 2\.$/,
  )
  rejects(
    edit((l) => Object.assign(l, { version: '1' })),
    /layout\.version must be 1 or 2, not "1"/,
  )
  rejects(
    edit((l) => Object.assign(l, { extra: true })),
    /unexpected field "extra"/,
  )
  rejects(
    edit((l) => Reflect.deleteProperty(l, 'pieces')),
    /layout is missing "pieces"/,
  )
  rejects(
    edit((l) => Object.assign(l, { name: '   ' })),
    /layout\.name must not be blank/,
  )
  rejects(
    edit((l) => Object.assign(l, { land: 'lunar' })),
    /layout\.land must be one of alpine, plain, winter/,
  )
  rejects(
    edit((l) => Object.assign(l, { width: 5000 })),
    /layout\.width must be a whole number from 16 to 1024/,
  )
  rejects(
    edit((l) => Object.assign(l, { depth: 100.5 })),
    /layout\.depth must be a whole number/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[3], { kind: 'castle' })),
    /pieces\[3\]\.kind must be one of pine/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[0], { x: null })),
    /pieces\[0\]\.x must be a number .* not null/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[0], { z: 999 })),
    /pieces\[0\]\.z must be a number from -160 to 160/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[1], { id: l.pieces[0].id })),
    /pieces\[1\]\.id repeats the ID/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[1], { scale: 0 })),
    /pieces\[1\]\.scale/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[1], { seed: 1.5 })),
    /pieces\[1\]\.seed must be a whole number/,
  )
  rejects(
    edit((l) => Object.assign(l.pieces[1], { id: 'a\u0000b' })),
    /control character/,
  )
})

test('track plans that cannot run are refused before reaching the renderer', () => {
  rejects(
    edit((l) => (l.network.tracks[0].b = 'nowhere')),
    /tracks\[0\]\.b refers to a missing node "nowhere"/,
  )
  rejects(
    edit((l) => Reflect.deleteProperty(l.network.tracks[0], 'c2')),
    /needs both control points/,
  )
  rejects(
    edit((l) => Object.assign(l.network.tracks[0], { structure: 'aqueduct' })),
    /tracks\[0\]\.structure must be one of ground, bridge, tunnel/,
  )
  rejects(
    edit((l) => l.network.nodes.push({ ...l.network.nodes[0] })),
    /nodes\[\d+\]\.id repeats the ID "west"/,
  )
  rejects(
    edit((l) => Object.assign(l.network.nodes[0], { x: 300 })),
    /nodes\[0\]\.x must be a number from -240 to 240/,
  )
  rejects(
    edit((l) => {
      l.network.nodes.push({ id: 'twin', x: -76, y: 26, z: 51 })
      l.network.tracks.push({ id: 'stub', a: 'west', b: 'twin', structure: 'ground' })
    }),
    /tracks\[\d+\] cannot be laid: Track must be at least 5 cm long/,
  )
  rejects(
    edit((l) => (l.network.switches.home = 'viaduct')),
    /switches\["home"\] selects "viaduct"/,
  )
  rejects(
    edit((l) => (l.network.switches.ghost = 'viaduct')),
    /switches\["ghost"\] refers to a missing node/,
  )
  rejects(
    '{"version":1,"name":"x","land":"plain","seed":1,"width":64,"depth":64,"network":{"nodes":[],"tracks":[],"switches":{"__proto__":"x"}},"trains":[],"pieces":[],"strokes":[]}',
    /switches\["__proto__"\] refers to a missing node/,
  )
  rejects(
    edit((l) => {
      for (const id of ['x1', 'x2']) l.network.nodes.push({ id, x: 0, y: 0, z: 0 })
      l.network.tracks.push(
        {
          id: 'loop',
          a: 'x1',
          b: 'x1',
          c1: { x: 30, y: 0, z: 30 },
          c2: { x: -30, y: 0, z: 30 },
          structure: 'ground',
        },
        {
          id: 'spur',
          a: 'x1',
          b: 'x2',
          c1: { x: 5, y: 0, z: -5 },
          c2: { x: 5, y: 0, z: -10 },
          structure: 'ground',
        },
      )
    }),
    /network is not a working track plan: Split a loop before branching it/,
  )
})

test('trains and terrain must fit the board and the track', () => {
  rejects(
    edit((l) => (l.trains[0].vehicles = ['electric', 'tram' as Vehicle])),
    /vehicles\[1\] must be one of electric/,
  )
  rejects(
    edit((l) => (l.trains[0].vehicles = [])),
    /vehicles needs at least 1 entry/,
  )
  rejects(
    edit((l) => (l.trains[0].cursor.track = 'gone')),
    /cursor\.track refers to a missing track "gone"/,
  )
  rejects(
    edit((l) => (l.trains[0].cursor.s = 500)),
    /cursor\.s must be a number from 0 to/,
  )
  rejects(
    edit((l) => (l.trains[0].speed = 99)),
    /trains\[0\]\.speed must be a number from -22 to 22/,
  )
  rejects(
    edit((l) => (l.trains[0].color = 'red')),
    /colour like "#b72724"/,
  )
  rejects(
    edit((l) =>
      Object.assign(l.trains[0], {
        cursor: { track: 'viaduct', s: 20, dir: 1 },
        route: { behind: ['lake'], ahead: [] },
      }),
    ),
    /trains\[0\] does not fit on the track/,
  )
  rejects(
    edit((l) =>
      l.trains.push({ ...l.trains[0], id: 'r2', cursor: { track: 'viaduct', s: 70, dir: 1 } }),
    ),
    /trains\[0\] overlaps another train/,
  )
  rejects(
    edit((l) => l.trains.push({ ...l.trains[0] })),
    /trains\[1\]\.id repeats the ID "r1"/,
  )
  rejects(
    edit((l) => l.strokes.push({ x: 0, z: 0, radius: 500, delta: 1 })),
    /strokes\[0\]\.radius/,
  )
  rejects(
    edit((l) => {
      for (let i = 0; i < 4000; i++) l.strokes.push({ x: 0, z: 0, radius: 100, delta: 0.1 })
    }),
    /strokes\[\d+\] pushes terrain shaping past the limit/,
  )
  rejects(
    edit((l) => l.lanes?.push({ width: 3, points: [[0, 0]] })),
    /points needs at least 2 entries/,
  )
  rejects(
    edit((l) =>
      l.lanes?.push({
        width: 3,
        points: [
          [0, 0],
          [0, 999],
        ],
      }),
    ),
    /points\[1\]\.z must be a number/,
  )
  rejects(
    edit((l) => l.lanes?.push({ width: 3, points: [[0, 0, 1] as never, [1, 1]] })),
    /points\[0\] has 3 entries/,
  )
})

test('encoding refuses layouts it could not read back', () => {
  const layout = lichtensee()
  layout.trains[0].speed = Number.NaN
  assert.throws(() => encodeLayout(layout), /trains\[0\]\.speed must be a number .* not null/)
  const cyclic = lichtensee() as Layout & { self?: unknown }
  cyclic.self = cyclic
  assert.throws(() => encodeLayout(cyclic), /cannot be written as JSON/)
})
