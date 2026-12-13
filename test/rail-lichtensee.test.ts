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
import { lichtensee } from '../src/world/lichtensee.ts'

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

test('the Alpen Express completes the main and passing roads both ways with continuous rigid frames', () => {
  for (const passing of [false, true]) {
    const { network, trains } = lichtensee()
    const graph = new RailGraph(network)
    const engine = trains[0]
    assert.ok(canPlaceTrain(graph, engine))
    if (passing) {
      assert.ok(setSwitch(graph, trains, 'home', 'entry'))
      assert.ok(setSwitch(graph, trains, 'starter', 'exit'))
    }
    const omit = passing ? ['platform-road'] : ['entry', 'refuge', 'exit']
    const route = network.tracks.map((t) => t.id).filter((id) => !omit.includes(id))
    const length = route.reduce((sum, id) => sum + graph.length(id), 0)
    const start = { ...engine.cursor }
    const speed = engine.throttle * STOCK.electric.maxSpeed
    const steps = Math.ceil((length / speed) * 10)
    for (const direction of [1, -1] as const) {
      engine.speed = direction * speed
      engine.direction = direction
      const seen = new Set<string>()
      let previous = trainPoses(graph, engine)
      for (let i = 0; i < steps; i++) {
        stepTrains(graph, trains, length / (steps * speed))
        const poses = trainPoses(graph, engine)
        seen.add(engine.cursor.track)
        for (const [index, pose] of poses.entries()) {
          const spacing = distance(pose.front.position, pose.rear.position)
          assert.ok(Math.abs(spacing - STOCK[pose.vehicle].wheelbase) < 1e-6)
          assert.ok(distance(previous[index].position, pose.position) <= (length / steps) * 1.01)
          assert.ok(distance(previous[index].tangent, pose.tangent) < 0.08)
        }
        previous = poses
      }
      assert.deepEqual(seen, new Set(route))
      assert.equal(engine.cursor.track, start.track)
      assert.equal(engine.cursor.dir, start.dir)
      assert.ok(Math.abs(engine.cursor.s - start.s) < 1e-6)
    }
  }
})
