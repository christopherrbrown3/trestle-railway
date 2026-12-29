import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { STOCK } from '../src/rail/types.ts'
import { Bedrock } from '../src/view/bedrock.ts'
import { Cameras } from '../src/view/cameras.ts'
import { asV, v, Y } from '../src/view/parts.ts'
import { ELBOW, Spans } from '../src/view/spans.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { steelwork } from './fixtures/bridges.ts'

// Follow used to fly through the steel viaduct of Laurel Gap, which runs beside the coal loop just
// where the lens hangs. The lines of sight here run into the bridges as drawn, not as the camera
// takes them to be.

const layout = laurelgap()
const graph = new RailGraph(layout.network)
const field = new Field(layout, graph)
const ledges = new Bedrock(field, new Ways(field, graph))
const steel = steelwork(field, graph)
const HZ = 30

for (const [screen, aspect] of [
  ['a wide screen', 1680 / 871],
  ['an upright phone', 390 / 844],
] as const)
  for (const start of layout.trains)
    test(`no bridge comes before Follow on a whole lap of the ${start.name}, on ${screen}`, async () => {
      const bridges = await steel
      for (const run of ['ahead', 'astern', 'turned round'] as const) {
        const train = structuredClone(start)
        train.throttle = 0.5
        if (run === 'astern') {
          train.direction = -1
          train.speed = 0
        }
        if (run === 'turned round') train.cursor.dir = train.cursor.dir === 1 ? -1 : 1
        const rig = new Cameras()
        rig.camera.aspect = aspect
        rig.ledges = ledges
        rig.reset(field, true)
        const half = STOCK[train.vehicles[0]].length / 2 - 1.5
        const passed = new Set<string>()
        let looks = 0
        for (let i = 0, far = 0; far < 1350; i++) {
          assert.ok(i < 9000, `${run}: only ${far.toFixed(0)} m`)
          if (i) stepTrains(graph, [train], 1 / HZ)
          far += Math.abs(train.speed) / HZ
          const pose = trainPoses(graph, train)[0]
          const engine = asV(pose.position)
          rig.update(i ? 1 / HZ : 0, field, graph, { train, pose, eye: v() })
          passed.add(train.cursor.track)
          if (rig.inCab || i % 3) continue
          if (graph.span(train.cursor.track).track.structure === 'tunnel') continue
          looks++
          const lens = rig.camera.position
          const where = `${run}, ${far.toFixed(0)} m, on ${train.cursor.track}`
          for (const along of [-half, 0, half]) {
            const mark = engine.clone().addScaledVector(asV(pose.tangent), along)
            const gap = bridges.hit(mark.addScaledVector(Y, 2.4), lens)
            assert.equal(gap, Infinity, `${where}: a bridge hides the engine`)
          }
          // Nor does one stand close before the lens, beside the train.
          for (const x of [-0.9, -0.45, 0, 0.45, 0.9])
            for (const y of [-0.8, 0, 0.8]) {
              const ray = v(x, y, 0.5).unproject(rig.camera).sub(lens).setLength(6)
              const gap = bridges.hit(lens, ray.add(lens))
              assert.equal(gap, Infinity, `${where}: a bridge ${gap.toFixed(1)} m from the lens`)
            }
        }
        assert.ok(looks > 800, `${run}: only ${looks} looks`)
        const girder = start === layout.trains[1] ? 'narrows' : 'falls-girder'
        assert.ok(passed.has(girder), `${run}: the lap crosses the ${girder}`)
      }
    })

test('the lens draws in before the viaduct without a jolt', () => {
  const train = structuredClone(layout.trains[1])
  train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = 1680 / 871
  rig.ledges = ledges
  rig.reset(field, true)
  const prior = v()
  let nearest = Infinity,
    frames = 0
  for (let i = 0; frames < 500; i++) {
    assert.ok(i < 9000)
    if (i) stepTrains(graph, [train], 1 / HZ)
    const pose = trainPoses(graph, train)[0]
    rig.update(i ? 1 / HZ : 0, field, graph, { train, pose, eye: v() })
    const arm = rig.camera.position.clone().sub(asV(pose.position))
    // Where the lens used to swing to and fro through the deck.
    const { x, z } = pose.position
    if (i > 600 && x > -138 && x < -20 && z > 68) {
      frames++
      nearest = Math.min(nearest, arm.length())
      const speed = arm.distanceTo(prior) * HZ
      assert.ok(speed < 8, `the lens moves ${speed.toFixed(1)} m/s against the train at ${x}`)
    }
    prior.copy(arm)
  }
  assert.ok(nearest > 30, `the lens keeps back ${nearest.toFixed(0)} m`)
})

test('a bridge stops the arm at its near side, unless the lens looks from the bridge or over a train on it', () => {
  const spans = new Spans(field, graph)
  const { x, y, z } = graph.sample({ track: 'viaduct', s: 110, dir: 1 }).position
  const south = (away: number, up: number) => ({ x, y: y + up, z: z + away })
  const before = spans.free(south(-40, -15), south(5, 0))
  assert.ok(before > 0.5 && before < 1)
  assert.ok(45 * before < 40 - field.profile.clear - ELBOW, 'it stops clear of the railing')
  assert.ok(spans.free(south(-40, -15), south(5, -10)) < 1, 'the towers stop it as the deck does')
  assert.equal(spans.free(south(-40, -15), south(-10, 0)), 1, 'before the bridge it is free')
  assert.equal(spans.free(south(-40, 0), south(5, 20)), 1, 'and so it is high over it')
  assert.equal(spans.free(south(0, 1.85), south(35, 14)), 1, 'its own bridge is not in the way')
})
