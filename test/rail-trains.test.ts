import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type Cursor,
  canPlaceTrain,
  type Network,
  occupancy,
  type Point,
  RailGraph,
  STOCK,
  setSwitch,
  splitTrack,
  stepTrains,
  switchLocked,
  type Track,
  type Train,
  trainPoses,
} from '../src/rail/index.ts'

const node = (id: string, x: number, z = 0, y = 0) => ({ id, x, y, z })
const track = (id: string, a: string, b: string): Track => ({ id, a, b, structure: 'ground' })
const cursor = (track: string, s: number, dir: 1 | -1 = 1): Cursor => ({ track, s, dir })
const close = (a: number, b: number, delta = 1e-6) =>
  assert.ok(Math.abs(a - b) < delta, `Expected ${a} ≈ ${b}`)
const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

function train(id: string, at: Cursor, overrides: Partial<Train> = {}): Train {
  return {
    id,
    name: id,
    lights: true,
    color: '#cc3311',
    vehicles: ['electric', 'coach'],
    cursor: at,
    speed: 0,
    throttle: 1,
    direction: 1,
    brake: false,
    ...overrides,
  }
}

function line(length = 300): Network {
  return { nodes: [node('a', 0), node('b', length)], tracks: [track('line', 'a', 'b')], switches: {} }
}

function turnout(): Network {
  return {
    nodes: [node('a', -100), node('b', 0), node('c', 130), node('d', 130, 22, 5)],
    tracks: [
      track('stem', 'a', 'b'),
      track('main', 'b', 'c'),
      {
        ...track('side', 'd', 'b'),
        structure: 'bridge',
        c1: { x: 80, y: 4, z: 22 },
        c2: { x: 40, y: 0, z: 0 },
      },
    ],
    switches: { b: 'main' },
  }
}

function circuit(radius = 75): Network {
  const r = radius
  const k = (r * 4 * (Math.SQRT2 - 1)) / 3
  return {
    nodes: [node('a', r, 0), node('b', 0, r), node('c', -r, 0), node('d', 0, -r)],
    tracks: [
      { ...track('ab', 'a', 'b'), c1: { x: r, y: 0, z: k }, c2: { x: k, y: 0, z: r } },
      { ...track('cb', 'c', 'b'), c1: { x: -r, y: 0, z: k }, c2: { x: -k, y: 0, z: r } },
      { ...track('cd', 'c', 'd'), c1: { x: -r, y: 0, z: -k }, c2: { x: -k, y: 0, z: -r } },
      { ...track('da', 'd', 'a'), c1: { x: k, y: 0, z: -r }, c2: { x: r, y: 0, z: -k } },
    ],
    switches: {},
  }
}

test('consist order, over-coupler distance, bogie chord and grade follow the rail in both orientations', () => {
  const network = line(80)
  network.nodes[1].y = 60
  const graph = new RailGraph(network)
  for (const dir of [1, -1] as const) {
    const engine = train('A', cursor('line', 50, dir), { vehicles: ['electric', 'coach', 'boxcar'] })
    const poses = trainPoses(graph, engine)
    for (const [i, offset] of [0, -13.5, -26].entries()) {
      const pose = poses[i]
      const s = 50 + dir * offset
      const { wheelbase } = STOCK[pose.vehicle]
      close(pose.position.x, 0.8 * s)
      close(pose.position.y, 0.6 * s)
      close(pose.tangent.x, dir * 0.8)
      close(pose.tangent.y, dir * 0.6)
      close(pose.front.position.x, 0.8 * (s + (dir * wheelbase) / 2))
      close(pose.rear.position.x, 0.8 * (s - (dir * wheelbase) / 2))
    }
  }
  const circle = new RailGraph(circuit())
  const poses = trainPoses(circle, train('B', cursor('ab', 3)))
  for (const { front, rear, vehicle, position } of poses) {
    const chord = distance(front.position, rear.position)
    close(chord, STOCK[vehicle].wheelbase)
    close(distance(front.position, position), chord / 2)
    close(distance(rear.position, position), chord / 2)
    assert.ok(distance(front.tangent, rear.tangent) > 0.05)
  }
})

test('acceleration, limiting stock, coasting, brake hold and reversal always preserve the nose', () => {
  const graph = new RailGraph(line(5000))
  const engine = train('A', cursor('line', 100), { vehicles: ['diesel', 'coach'] })
  stepTrains(graph, [engine], 4)
  close(engine.speed, 5)
  close(engine.cursor.s, 110)
  stepTrains(graph, [engine], 20)
  close(engine.speed, 16)
  engine.throttle = 0
  stepTrains(graph, [engine], 1)
  close(engine.speed, 15)
  engine.brake = true
  engine.throttle = 1
  stepTrains(graph, [engine], 1)
  close(engine.speed, 12.8)
  stepTrains(graph, [engine], 8)
  assert.equal(engine.speed, 0)
  const stopped = engine.cursor.s
  stepTrains(graph, [engine], 1)
  close(engine.cursor.s, stopped)
  engine.brake = false
  stepTrains(graph, [engine], 4)
  engine.direction = -1
  stepTrains(graph, [engine], 1)
  close(engine.speed, 2.8)
  stepTrains(graph, [engine], 5)
  assert.ok(engine.speed < 0)
  assert.equal(engine.cursor.dir, 1)
  close(trainPoses(graph, engine)[0].tangent.x, 1)
})

test('service braking parks each outer coupler at the end of the line and allows departure', () => {
  const graph = new RailGraph(line())
  const engine = train('A', cursor('line', 50), { vehicles: ['electric', 'coach', 'coach'] })
  let speed = 0
  for (let i = 0; i < 1800; i++) {
    stepTrains(graph, [engine], 1 / 60)
    assert.ok((speed - engine.speed) * 60 <= 2.200001)
    speed = engine.speed
    assert.ok(engine.cursor.s <= 294 + 1e-8)
  }
  close(engine.cursor.s, 294)
  assert.equal(engine.speed, 0)
  engine.direction = -1
  stepTrains(graph, [engine], 40)
  close(engine.cursor.s, 36)
  assert.equal(engine.speed, 0)
  engine.direction = 1
  stepTrains(graph, [engine], 1)
  assert.ok(engine.cursor.s > 36)
})

test('trailing arrivals, JSON reload and a multi-car reversal retrace the occupied branch', () => {
  const network = turnout()
  const graph = new RailGraph(network)
  const engine = train('A', cursor('side', graph.length('side') - 4), {
    speed: 4,
    throttle: 4 / 21,
    vehicles: ['electric', 'coach', 'coach'],
  })
  stepTrains(graph, [engine], 2)
  assert.equal(engine.cursor.track, 'stem')
  assert.equal(engine.cursor.dir, -1)
  assert.deepEqual(engine.route, { behind: ['side'], ahead: [] })
  assert.equal(graph.selected('b'), 'main')
  assert.equal(switchLocked(graph, [engine], 'b'), true)
  assert.equal(setSwitch(graph, [engine], 'b', 'side'), false)
  const restored = JSON.parse(JSON.stringify(engine)) as Train
  const savedGraph = new RailGraph(JSON.parse(JSON.stringify(network)))
  assert.deepEqual(trainPoses(graph, engine), trainPoses(savedGraph, restored))
  restored.direction = -1
  let previous = trainPoses(savedGraph, restored)
  for (let i = 0; i < 600; i++) {
    stepTrains(savedGraph, [restored], 1 / 60)
    const current = trainPoses(savedGraph, restored)
    for (const [i, pose] of current.entries()) {
      assert.ok(distance(pose.position, previous[i].position) <= 4 / 60 + 1e-7)
      // The rigid chord lets the individual pivots shift slightly as curvature changes.
      assert.ok(distance(pose.front.position, previous[i].front.position) <= 4 / 60 + 0.0001)
      assert.ok(distance(pose.rear.position, previous[i].rear.position) <= 4 / 60 + 0.0001)
      close(distance(pose.front.position, pose.rear.position), STOCK[pose.vehicle].wheelbase)
    }
    previous = current
  }
  assert.equal(restored.cursor.track, 'side')
  assert.equal(restored.cursor.dir, 1)
  assert.equal(restored.speed, -4)
  assert.equal(switchLocked(savedGraph, [restored], 'b'), false)
  assert.equal(setSwitch(savedGraph, [restored], 'b', 'side'), true)
  assert.equal(setSwitch(savedGraph, [restored], 'b', 'stem'), false)
})

test('a front overhang holds its choice even when loading different live points', () => {
  const network = turnout()
  const graph = new RailGraph(network)
  const engine = train('A', cursor('stem', 96), { speed: 4, throttle: 4 / 21 })
  assert.ok(setSwitch(graph, [], 'b', 'side'))
  stepTrains(graph, [engine], 0)
  assert.deepEqual(engine.route, { behind: [], ahead: ['side'] })
  network.switches.b = 'main'
  stepTrains(graph, [engine], 2)
  assert.equal(engine.cursor.track, 'side')
  assert.equal(engine.cursor.dir, -1)
  assert.deepEqual(engine.route, { behind: ['stem'], ahead: [] })
  assert.equal(switchLocked(graph, [engine], 'b'), true)
  stepTrains(graph, [engine], 6)
  assert.equal(switchLocked(graph, [engine], 'b'), false)
  assert.deepEqual(engine.route, { behind: [], ahead: [] })
})

test('long closed runs use real distance across parameter reversals and keep bounded history', () => {
  const graph = new RailGraph(circuit())
  const start = cursor('ab', 15)
  const engine = train('A', start, {
    speed: 11.25,
    throttle: 0.625,
    vehicles: ['electric', 'coach', 'boxcar'],
  })
  stepTrains(graph, [engine], 1200)
  const expected = graph.offset(start, 13500)
  assert.equal(engine.cursor.track, expected.track)
  assert.equal(engine.cursor.dir, expected.dir)
  close(engine.cursor.s, expected.s)
  assert.ok(engine.route && engine.route.ahead.length + engine.route.behind.length <= 1)
  engine.speed = -11.25
  engine.direction = -1
  stepTrains(graph, [engine], 1200)
  close(engine.cursor.s, start.s)
  assert.equal(engine.cursor.track, start.track)
  assert.equal(engine.cursor.dir, start.dir)
  const restored = structuredClone(engine)
  stepTrains(graph, [engine], 4)
  for (let i = 0; i < 240; i++) stepTrains(graph, [restored], 1 / 60)
  assert.deepEqual(engine, restored)
})

test('opposing trains share braking distance, stop short and are independent of array order', () => {
  const graph = new RailGraph(line())
  const a = train('A', cursor('line', 35))
  const b = train('B', cursor('line', 265, -1))
  const other = structuredClone([b, a])
  let va = 0
  let vb = 0
  for (let i = 0; i < 1500; i++) {
    stepTrains(graph, [a, b], 1 / 60)
    assert.ok(a.cursor.s + 13 <= b.cursor.s + 1e-7)
    assert.ok((va - a.speed) * 60 <= 2.200001)
    assert.ok((vb - b.speed) * 60 <= 2.200001)
    va = a.speed
    vb = b.speed
  }
  assert.equal(a.speed, 0)
  assert.equal(b.speed, 0)
  close(b.cursor.s - a.cursor.s, 13)
  stepTrains(graph, other, 25)
  assert.deepEqual([b, a], other)
})

test('crossing trains wait at an explicit diamond and a separated line remains clear', () => {
  const network: Network = {
    nodes: [
      node('a', -100),
      node('b', 0),
      node('c', 100),
      node('d', 0, -100),
      node('e', 0, 100),
      node('f', -100, 0, 12),
      node('g', 100, 0, 12),
    ],
    tracks: [
      track('ab', 'a', 'b'),
      track('bc', 'b', 'c'),
      track('db', 'd', 'b'),
      track('be', 'b', 'e'),
      track('fg', 'f', 'g'),
    ],
    switches: {},
  }
  const graph = new RailGraph(network)
  const a = train('A', cursor('ab', 35))
  const b = train('B', cursor('db', 35))
  const high = train('C', cursor('fg', 35))
  let waited = false
  for (let i = 0; i < 300; i++) {
    stepTrains(graph, [b, a, high], 0.1)
    assert.ok(!(switchLocked(graph, [a], 'b') && switchLocked(graph, [b], 'b')))
    if (b.speed < a.speed) waited = true
    const x = graph.sample(a.cursor).position.x
    close(x, graph.sample(high.cursor).position.x)
  }
  assert.ok(waited)
  assert.equal(a.cursor.track, 'bc')
  assert.equal(b.cursor.track, 'be')
  close(a.cursor.s, 94)
  close(b.cursor.s, 94)
})

test('cubic split preserves grade, structure, selected end and bogies, including a second cut', () => {
  const network = turnout()
  network.switches.b = 'side'
  const old = new RailGraph(network)
  const s = old.length('side') * 0.58
  const engine = train('A', cursor('side', s + 3, -1))
  const before = trainPoses(old, engine)
  const cut = splitTrack(network, [engine], 'side', s, 'split', 'short')
  close(distance(cut, old.sample(cursor('side', s)).position), 0)
  assert.equal(network.switches.b, 'short')
  assert.equal(network.tracks.at(-1)?.structure, 'bridge')
  assert.equal(engine.cursor.track, 'short')
  close(engine.cursor.s, 3)
  assert.deepEqual(engine.route, { behind: [], ahead: ['side'] })
  let graph = new RailGraph(network)
  close(graph.length('side') + graph.length('short'), old.length('side'))
  for (let i = 0; i <= 50; i++) {
    const distanceAlong = (old.length('side') * i) / 50
    const original = old.sample(cursor('side', distanceAlong))
    const edited = graph.sample(graph.offset(cursor('side', 0), distanceAlong))
    close(distance(original.position, edited.position), 0)
    close(distance(original.tangent, edited.tangent), 0)
  }
  splitTrack(network, [engine], 'short', 10, 'another', 'last')
  assert.deepEqual(engine.route, { behind: ['last'], ahead: ['side'] })
  assert.equal(network.switches.b, 'last')
  graph = new RailGraph(network)
  for (const [i, pose] of trainPoses(graph, engine).entries()) {
    close(distance(pose.front.position, before[i].front.position), 0)
    close(distance(pose.rear.position, before[i].rear.position), 0)
  }
})

test('exact endpoint splits preserve a saved route while edits that fail leave the world unchanged', () => {
  const network = turnout()
  const graph = new RailGraph(network)
  const engine = train('A', cursor('stem', 95, -1), { route: { behind: ['side'], ahead: [] } })
  const original = trainPoses(graph, engine)
  splitTrack(network, [engine], 'stem', 95, 'joint', 'short')
  splitTrack(network, [engine], 'side', graph.length('side') - 4, 'joint2', 'siding')
  const edited = new RailGraph(network)
  assert.deepEqual(
    occupancy(edited, engine).map((s) => s.track),
    ['side', 'siding', 'short', 'stem'],
  )
  for (const [i, pose] of trainPoses(edited, engine).entries()) {
    close(distance(pose.position, original[i].position), 0)
  }
  const before = structuredClone({ network, engine })
  for (const [s, id, edge] of [
    [0, 'xx', 'yy'],
    [10, 'joint', 'yy'],
    [10, 'xx', 'main'],
    [NaN, 'xx', 'yy'],
  ] as const) {
    assert.throws(() => splitTrack(network, [engine], 'stem', s, id, edge), RangeError)
    assert.deepEqual({ network, engine }, before)
  }
})

test('bad saves, undersized loops, impossible placements and nonfinite steps fail before movement', () => {
  const graph = new RailGraph(line())
  const a = train('A', cursor('line', 50))
  assert.ok(canPlaceTrain(graph, a))
  assert.equal(canPlaceTrain(graph, train('B', cursor('line', 60)), [a]), false)
  const tiny = new RailGraph(circuit(3))
  assert.equal(canPlaceTrain(tiny, train('B', cursor('ab', 1))), false)
  for (const patch of [
    { speed: Infinity },
    { throttle: NaN },
    { cursor: cursor('line', 0) },
    { cursor: cursor('line', 300) },
    { vehicles: [] },
    { cursor: cursor('missing', 10) },
    { route: { ahead: ['x'], behind: [] } },
    { id: 'A' },
  ]) {
    const b = train('B', cursor('line', 250), patch)
    assert.equal(canPlaceTrain(graph, b, [a]), false)
    assert.throws(() => stepTrains(graph, [a, b], 1), RangeError)
    assert.equal(a.cursor.s, 50)
  }
  for (const dt of [Infinity, NaN, -1, 1e9])
    assert.throws(() => stepTrains(graph, [a], dt), RangeError)
})

test('a split just ahead of a train cannot release the turnout approach lock', () => {
  const network = turnout()
  const trainA = train('A', cursor('stem', 92))
  assert.equal(switchLocked(new RailGraph(network), [trainA], 'b'), true)
  splitTrack(network, [trainA], 'stem', 99.5, 'join', 'last-half')
  const graph = new RailGraph(network)
  assert.equal(setSwitch(graph, [trainA], 'b', 'side'), false)
  trainA.cursor.s = 90
  assert.equal(setSwitch(graph, [trainA], 'b', 'side'), true)
  stepTrains(graph, [trainA], 6)
  assert.equal(trainA.cursor.track, 'side')
  assert.deepEqual(trainA.route?.behind, ['last-half', 'stem'])
})
