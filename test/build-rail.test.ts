import assert from 'node:assert/strict'
import test from 'node:test'
import {
  addRail,
  addRailTemplate,
  moveRailNode,
  previewRail,
  type RailSpot,
  removeRail,
  reshapeRail,
  setRailStructure,
  snapRail,
} from '../src/build/rail-tools.ts'
import {
  type Cursor,
  canPlaceTrain,
  type Point,
  RailGraph,
  setSwitch,
  stepTrains,
  switchLocked,
  type Train,
  trainPoses,
} from '../src/rail/index.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'

const point = (x: number, z: number, y = 5.51): Point => ({ x, y, z })
const free = (x: number, z: number, y = 5.51): RailSpot => ({ kind: 'free', point: point(x, z, y) })
const close = (a: number, b: number, error = 1e-6) =>
  assert.ok(Math.abs(a - b) < error, `Expected ${a} ≈ ${b}`)
const same = (a: Point, b: Point) => close(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), 0)
function express(cursor: Cursor): Train {
  return {
    id: 'express',
    name: 'Express',
    vehicles: ['electric', 'coach', 'coach', 'coach'],
    cursor,
    color: '#abc123',
    throttle: 0.5,
    speed: 10.5,
    brake: false,
    direction: 1,
    lights: true,
  }
}

test('snap prefers nearby joints, honours deck heights, and grids only free space', () => {
  const world = emptyLayout()
  const span = addRail(world, free(-80, 0), free(80, 0))
  const bridge = addRail(world, free(0, -80, 14), free(0, 80, 14), { structure: 'bridge' })
  const end = snapRail(world, point(-78.4, 0.1))
  assert.equal(end.kind, 'node')
  same(end.point, point(-80, 0))
  for (const [y, id] of [
    [5.5, span.tracks[0]],
    [13.5, bridge.tracks[0]],
  ] as const) {
    const hit = snapRail(world, point(0, 0, y))
    assert.equal(hit.kind, 'track')
    assert.equal(hit.track, id)
    close(hit.s, 80)
  }
  assert.equal(snapRail(world, point(5, 0.2), 0.1).kind, 'free')
  assert.equal(snapRail(world, point(3, 0), -1).kind, 'free')
  assert.deepEqual(snapRail(world, point(8.6, 13.7, 7.2), 2, 5), free(10, 15, 7.2))
  assert.equal(world.network.nodes.length, 4)
  assert.equal(world.network.tracks.length, 2)
})

test('preview, grade and commit agree without changing the original layout during preview', () => {
  const world = emptyLayout()
  const copy = structuredClone(world)
  const a = free(-50, 0, 2),
    b = free(50, 0, 7)
  const preview = previewRail(world, a, b, { structure: 'tunnel' })
  assert.deepEqual(world, copy)
  assert.ok(!preview.error)
  close(preview.grade, 5)
  close(preview.length, Math.hypot(100, 5))
  const edge = addRail(world, a, b, { structure: 'tunnel' })
  close(new RailGraph(world.network).length(edge.tracks[0]), preview.length)
  assert.equal(world.network.tracks[0].structure, 'tunnel')
  setRailStructure(world, edge.tracks[0], 'bridge')
  assert.equal(world.network.tracks[0].structure, 'bridge')
})

test('tight-curve and board-edge notes use each layout gauge profile', () => {
  for (const [gauge, warn] of [
    ['metre', false],
    ['standard', true],
  ] as const) {
    const world = emptyLayout()
    world.gauge = gauge
    // The midpoint radius is 37.5 m. The nearer end is 2.4 m from the board edge.
    const end = world.width / 2 - 2.4
    const a = free(end - 60, 0),
      b = free(end, 0)
    const preview = previewRail(world, a, b, { bow: 12 })
    assert.equal(preview.error, undefined)
    assert.equal(
      preview.warnings.some((note) => note.startsWith('Tight bend.')),
      warn,
    )
    assert.equal(
      preview.warnings.some((note) => note.includes('2.6 m')),
      warn,
    )
    assert.deepEqual(addRail(world, a, b, { bow: 12 }).warnings, preview.warnings)
    assert.equal(world.network.tracks.length, 1)
  }
  const legacy = emptyLayout()
  const end = legacy.width / 2 - 2
  const tight = addRail(legacy, free(end - 20, 0), free(end, 0), { bow: 5 })
  assert.match(tight.warnings.join(' '), /Tight bend.*16 m.*board edge.*2.2 m/)
})

test('parallel centres and paired bridge decks produce soft spacing notes only', () => {
  for (const [gauge, centres] of [
    ['metre', 4.4],
    ['standard', 5],
  ] as const) {
    const world = emptyLayout()
    world.gauge = gauge
    addRail(world, free(-80, 0), free(80, 0), { structure: 'bridge' })
    const notes = (gap: number, y = 5.51) =>
      previewRail(world, free(-50, gap, y), free(50, gap, y), { structure: 'bridge' }).warnings
    assert.deepEqual(notes(8), [])
    assert.deepEqual(notes(6, 12), [])
    assert.match(notes(7.9)[0], /Bridge tracks.*8 m/)
    assert.deepEqual(previewRail(world, free(-50, centres), free(50, centres)).warnings, [])
    const close = addRail(world, free(-50, centres - 0.1), free(50, centres - 0.1))
    assert.ok(close.warnings[0].includes(`${centres} m`))
    const changed = setRailStructure(world, close.tracks[0], 'bridge')
    assert.match(changed[0], /Bridge tracks.*8 m/)
    assert.equal(world.network.tracks.length, 2)
    assert.equal(world.network.tracks[1].structure, 'bridge')
    const adjacent = addRail(world, free(-40, -7), free(40, -7), { structure: 'bridge' })
    assert.deepEqual(adjacent.warnings, changed)
  }
})

test('signed bows, elevated through points and automatic tangent joins', () => {
  const world = emptyLayout()
  const {
    tracks: [id],
  } = addRail(world, free(-90, 0), free(0, 0), { curve: true, bow: 12 })
  let graph = new RailGraph(world.network)
  close(graph.nearestOnTrack(id, point(-45, 12)).distance, 0)
  const through = point(-23, -14, 9)
  reshapeRail(world, id, { through })
  graph = new RailGraph(world.network)
  close(graph.nearestOnTrack(id, through).distance, 0)
  reshapeRail(world, id, { curve: false })
  assert.equal(world.network.tracks[0].c1, undefined)
  const first = snapRail(world, point(0, 0))
  const turn = addRail(world, first, free(40, 40), { curve: true })
  graph = new RailGraph(world.network)
  const bend = turn.tracks[0]
  same(graph.sample({ track: bend, dir: 1, s: 0 }).tangent, point(1, 0, 0))
  same(graph.sample({ track: bend, dir: 1, s: graph.length(bend) }).tangent, point(0, 1, 0))
  close(graph.length(bend), 20 * Math.PI, 0.02)
})

test('two midspan anchors on one line create a switch at each end, in either picking order', () => {
  for (const reverse of [false, true]) {
    const world = emptyLayout()
    addRail(world, free(-110, 0), free(110, 0))
    const a = snapRail(world, point(-45, 0.1)),
      b = snapRail(world, point(45, -0.1))
    const branch = addRail(world, reverse ? b : a, reverse ? a : b, { bow: 10 })
    const graph = new RailGraph(world.network)
    assert.equal(world.network.tracks.length, 4)
    for (const node of [branch.start, branch.end]) {
      assert.equal(graph.branches(node).length, 2)
      assert.ok(graph.branches(node).includes(branch.tracks[0]))
      assert.ok(setSwitch(graph, [], node, branch.tracks[0]))
    }
    const first = world.network.tracks[0].id
    assert.equal(graph.offset({ track: first, dir: 1, s: 0 }, 80).track, branch.tracks[0])
    removeRail(world, branch.tracks[0])
    assert.equal(world.network.tracks.length, 3)
    assert.deepEqual(world.network.switches, {})
  }
})

test('a new crossing under a consist keeps both bogies, heading and continuing routes', () => {
  const world = emptyLayout()
  const {
    tracks: [line],
  } = addRail(world, free(-105, 0), free(105, 0), { bow: 23 })
  const before = new RailGraph(world.network)
  const engine = express({ track: line, dir: 1, s: before.length(line) / 2 + 6 })
  world.trains.push(engine)
  const original = trainPoses(before, engine)
  const a = free(0, -85),
    b = free(0, 85)
  const snapshot = structuredClone(world)
  assert.equal(previewRail(world, a, b).error, undefined)
  assert.deepEqual(world, snapshot)
  const crossing = addRail(world, a, b)
  const graph = new RailGraph(world.network)
  assert.equal(crossing.tracks.length, 2)
  assert.equal(world.network.tracks.length, 4)
  const joint = world.network.nodes.find((n) => graph.isJunction(n.id))
  assert.ok(joint)
  same(joint, point(0, 23))
  assert.equal(switchLocked(graph, [engine], joint.id), true)
  assert.equal(world.trains[0], engine)
  for (const [i, pose] of trainPoses(graph, engine).entries()) {
    same(pose.front.position, original[i].front.position)
    same(pose.rear.position, original[i].rear.position)
    same(pose.tangent, original[i].tangent)
  }
  const route = graph.offset({ track: crossing.tracks[0], dir: 1, s: 0 }, 120)
  assert.equal(route.track, crossing.tracks[1])
  stepTrains(graph, [engine], 4)
  assert.ok(graph.sample(engine.cursor).position.x > 40)
})

test('a bow crossing the same track twice cuts both curves in ascending route order', () => {
  const world = emptyLayout()
  addRail(world, free(-105, 0), free(105, 0))
  const swoop = addRail(world, free(-90, -20), free(90, -20), { bow: 40 })
  const graph = new RailGraph(world.network)
  assert.equal(world.network.nodes.length, 6)
  assert.equal(world.network.tracks.length, 6)
  assert.equal(swoop.tracks.length, 3)
  const length = swoop.tracks.reduce((sum, id) => sum + graph.length(id), 0)
  const start = { track: swoop.tracks[0], dir: 1 as const, s: 0 }
  same(graph.sample(graph.offset(start, length / 2)).position, point(0, 20))
  same(graph.sample(graph.offset(start, length)).position, point(90, -20))
})

test('unsafe crossings, overlaps, board exits and stale gestures reject atomically', () => {
  const world = emptyLayout()
  const orig = addRail(world, free(-80, 0), free(80, 0))
  const stale = snapRail(world, point(-40, 0))
  const before = structuredClone(world)
  for (const [a, b, re] of [
    [free(0, -50, 8), free(0, 50, 8), /5.6 m/],
    [free(-10, 0), free(100, 0), /overlap/],
    [free(80, 0), free(-80, 0), /overlap/],
    [free(115, 20), free(175, 20), /board/],
    [free(30, 30), free(30, 30), /different/],
  ] as const) {
    assert.match(previewRail(world, a, b).error ?? '', re)
    assert.throws(() => addRail(world, a, b), re)
    assert.deepEqual(world, before)
  }
  reshapeRail(world, orig.tracks[0], { bow: 15 })
  assert.match(previewRail(world, stale, free(-50, -30)).error ?? '', /changed/)
})

test('structure and geometry edits respect occupied track and preserve an attached control tangent', () => {
  const world = emptyLayout()
  const left = addRail(world, free(-120, 0), free(0, 0))
  const right = addRail(world, snapRail(world, point(0, 0)), free(100, 0))
  const engine = express({ track: left.tracks[0], dir: 1, s: 90 })
  world.trains.push(engine)
  moveRailNode(world, left.end, point(0, 15, 8))
  const graph = new RailGraph(world.network)
  const at = { track: left.tracks[0], s: graph.length(left.tracks[0]), dir: 1 as const }
  same(graph.sample(at).position, point(0, 15, 8))
  same(graph.sample(at).tangent, graph.sample({ track: right.tracks[0], s: 0, dir: 1 }).tangent)
  close(engine.cursor.s / graph.length(left.tracks[0]), 0.75)
  const before = structuredClone(world)
  assert.throws(() => removeRail(world, left.tracks[0]), /Express/)
  assert.throws(() => moveRailNode(world, left.end, point(240, 50)), /board/)
  assert.deepEqual(world, before)
  removeRail(world, right.tracks[0])
  assert.equal(world.network.nodes.length, 2)
  assert.throws(() => moveRailNode(world, left.end, point(-90, 0)), /occupied|overlap|fold/)
})

test('both instant templates take a four-car train around each available road both ways', () => {
  for (const type of ['oval', 'passing'] as const) {
    const world = emptyLayout()
    const result = addRailTemplate(world, type)
    const graph = new RailGraph(world.network)
    const engine = express(result.spawn)
    assert.ok(canPlaceTrain(graph, engine))
    assert.equal(result.warnings.length, 0)
    close(graph.sample(engine.cursor).position.y, 5.51)
    const tracks = result.tracks
    assert.equal(tracks.length, type === 'oval' ? 6 : 9)
    const corners = tracks.slice(1, 6)
    const roads = type === 'oval' ? [[tracks[0]]] : [[tracks[0]], tracks.slice(6)]
    for (const road of roads) {
      if (type === 'passing') {
        for (const id of Object.keys(world.network.switches)) {
          const branch = graph.branches(id).find((t) => road.includes(t))
          assert.ok(branch && setSwitch(graph, [], id, branch))
        }
      }
      const length = [...corners, ...road].reduce((sum, id) => sum + graph.length(id), 0)
      for (const direction of [1, -1] as const) {
        const at = { track: tracks[3], s: 20, dir: 1 as const }
        const train = { ...express(at), direction, speed: 10.5 * direction }
        stepTrains(graph, [train], length / 10.5)
        assert.equal(train.cursor.track, at.track)
        close(train.cursor.s, at.s)
        assert.equal(train.cursor.dir, 1)
      }
    }
  }
})

test('the first train on Lichtensee survives attaching a branch under it and keeps its route', () => {
  const world = lichtensee()
  const before = new RailGraph(world.network)
  const engine = world.trains[0]
  const original = trainPoses(before, engine)
  const at = before.sample({ track: 'viaduct', s: 45, dir: 1 })
  const branch = addRail(world, snapRail(world, at.position), free(48, 114, 26), {
    curve: true,
    structure: 'bridge',
  })
  const graph = new RailGraph(world.network)
  assert.equal(graph.branches(branch.start).length, 2)
  assert.ok(switchLocked(graph, world.trains, branch.start))
  for (const [i, pose] of trainPoses(graph, engine).entries()) {
    same(pose.position, original[i].position)
    same(pose.tangent, original[i].tangent)
  }
  stepTrains(graph, world.trains, 10)
  assert.equal(engine.cursor.track, 'embankment')
})
