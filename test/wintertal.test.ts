import assert from 'node:assert/strict'
import test from 'node:test'
import {
  canPlaceTrain,
  type Point,
  RailGraph,
  STOCK,
  setSwitch,
  stepTrains,
  trainPoses,
} from '../src/rail/index.ts'
import { Field } from '../src/world/field.ts'
import { wintertal } from '../src/world/wintertal.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

test('Wintertal joints carry continuous tangents, gentle grades and workable radii', () => {
  const { network } = wintertal()
  const graph = new RailGraph(network)
  assert.equal(Object.keys(network.switches).length, 4)
  for (const track of network.tracks) {
    const length = graph.length(track.id)
    const n = Math.ceil(length * 2)
    let previous = graph.sample({ track: track.id, dir: 1, s: 0 }).tangent
    for (let j = 1; j <= n; j++) {
      const sample = graph.sample({ track: track.id, dir: 1, s: (length * j) / n })
      const t = sample.tangent
      assert.ok(Math.abs(t.y) / Math.hypot(t.x, t.z) < 0.061, track.id)
      assert.ok(distance(previous, t) < length / n / 25, track.id)
      previous = t
    }
    for (const dir of [-1, 1] as const) {
      const leg = { track: track.id, dir }
      const next = graph.next(leg, 1)
      if (!next) continue
      const before = graph.sample({ ...leg, s: dir === 1 ? length : 0 })
      const after = graph.sample({ ...next, s: next.dir === 1 ? 0 : graph.length(next.track) })
      assert.ok(distance(before.position, after.position) < 1e-7)
      assert.ok(distance(before.tangent, after.tangent) < 1e-7, track.id)
    }
  }
})

test('the local freight makes two complete laps in either direction via both Firn roads', () => {
  const { network, trains } = wintertal()
  const graph = new RailGraph(network)
  const [engine, shuttle] = trains
  const parked = structuredClone(shuttle.cursor)
  const start = structuredClone(engine.cursor)
  assert.ok(trains.every((train) => canPlaceTrain(graph, train, trains)))
  const sidings = ['yard-lead', 'shuttle-bay', 'mill-lead', 'timber-bay']
  for (const viaLoop of [false, true]) {
    assert.ok(setSwitch(graph, trains, 'firn-home', viaLoop ? 'loop-in' : 'firn-east'))
    assert.ok(setSwitch(graph, trains, 'firn-starter', viaLoop ? 'loop-out' : 'firn-west'))
    const inactive = viaLoop ? ['firn-east', 'firn-west'] : ['loop-in', 'refuge', 'loop-out']
    const route = network.tracks
      .map((t) => t.id)
      .filter((id) => !inactive.includes(id) && !sidings.includes(id))
    const length = route.reduce((n, id) => n + graph.length(id), 0)
    assert.ok(length > 1300)
    for (const dir of [1, -1] as const) {
      engine.speed = dir * 5
      engine.direction = dir
      const seen = new Set<string>()
      const steps = Math.ceil(length * 2)
      let prev = trainPoses(graph, engine)
      for (let i = 0; i < steps; i++) {
        stepTrains(graph, trains, (length * 2) / (steps * 5))
        seen.add(engine.cursor.track)
        const poses = trainPoses(graph, engine)
        for (const [i, pose] of poses.entries()) {
          assert.ok(distance(prev[i].position, pose.position) <= 1.01)
          assert.ok(distance(prev[i].tangent, pose.tangent) < 0.05)
          assert.ok(
            Math.abs(
              distance(pose.front.position, pose.rear.position) - STOCK[pose.vehicle].wheelbase,
            ) < 1e-6,
          )
        }
        prev = poses
      }
      assert.deepEqual(seen, new Set(route))
      assert.equal(engine.cursor.track, start.track)
      assert.equal(engine.cursor.dir, start.dir)
      assert.ok(Math.abs(engine.cursor.s - start.s) < 1e-6)
      assert.deepEqual(shuttle.cursor, parked)
    }
  }
})

test('yard points admit the freight to the mill, then let the parked shuttle depart', () => {
  const { network, trains } = wintertal()
  const graph = new RailGraph(network)
  const [engine, shuttle] = trains
  assert.ok(setSwitch(graph, trains, 'firn-goods', 'yard-lead'))
  assert.ok(setSwitch(graph, trains, 'yard', 'mill-lead'))
  engine.cursor = { track: 'firn-east', s: 1, dir: 1 }
  stepTrains(graph, trains, 32)
  assert.equal(engine.cursor.track, 'timber-bay')
  assert.ok(Math.abs(engine.cursor.s - 20) < 1e-6)
  assert.equal(engine.speed, 0)
  assert.ok(setSwitch(graph, trains, 'yard', 'shuttle-bay'))
  shuttle.brake = false
  shuttle.throttle = 0.4
  stepTrains(graph, trains, 18)
  assert.equal(shuttle.cursor.track, 'upper-meadow')
  assert.equal(shuttle.cursor.dir, -1)
  assert.ok(shuttle.speed > 6)
})

test('Wintertal keeps the lower rail on a level shelf below the central arch', () => {
  const layout = wintertal()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const at = (track: string, offset = 0) =>
    graph.sample({ track, s: graph.length(track) / 2 + offset, dir: 1 }).position
  const lower = at('underpass'),
    upper = at('sky-arches')
  assert.ok(Math.hypot(lower.x - upper.x, lower.z - upper.z) < 1e-6)
  assert.equal(upper.y - lower.y, 17)
  assert.equal(Math.round(graph.length('sky-arches') / 16.5), 5)
  for (let s = -40; s <= 40; s += 0.5) {
    const p = at('underpass', s)
    assert.ok(Math.abs(field.at(p.x, p.z) - (p.y - 0.51)) < 0.01)
  }
  for (const id of ['ice-inlet', 'mill-race']) {
    const p = at(id)
    assert.ok(field.at(p.x, p.z) < 0)
  }
  for (let s = -34; s <= 34; s++) {
    const p = at('black-fell', s)
    assert.ok(field.at(p.x, p.z) > p.y + 6.5)
  }
  for (const p of layout.pieces) {
    assert.ok(field.at(p.x, p.z) >= 0, p.id)
    if (['pine', 'shrub', 'larch', 'boulder'].includes(p.kind)) {
      assert.ok(field.at(p.x, p.z, field.rail) > 4.5, p.id)
    }
  }
})

test('Wintertal is deterministic plain data with a second independently editable train', () => {
  const layout = wintertal()
  const saved = JSON.parse(JSON.stringify(layout))
  assert.deepEqual(layout, saved)
  assert.deepEqual(wintertal(), layout)
  assert.equal(new Set(layout.pieces.map((p) => p.id)).size, layout.pieces.length)
  assert.deepEqual(layout.trains[0].vehicles, ['diesel', 'boxcar', 'flatbed', 'coach'])
  assert.equal(layout.trains[0].speed, 5)
  assert.equal(layout.trains[1].speed, 0)
  layout.trains[1].throttle = 0.4
  layout.pieces.pop()
  assert.deepEqual(wintertal(), saved)
})
