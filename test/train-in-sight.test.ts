import assert from 'node:assert/strict'
import test from 'node:test'
import { Line3 } from 'three'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { STOCK } from '../src/rail/types.ts'
import { Bedrock } from '../src/view/bedrock.ts'
import { Cameras } from '../src/view/cameras.ts'
import { roadbed } from '../src/view/engineering.ts'
import { asV, at, v, Y } from '../src/view/parts.ts'
import { Sight } from '../src/view/sight.ts'
import { mastSides } from '../src/view/track.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'
import { stonework } from './fixtures/bridges.ts'

// Close-up used to stay where the train stood when it was chosen, often in a hillside (#168), and
// Follow took a newly chosen train on the arm it had for the last one, through rock (#166).

/** The trains of a layout under way, and how much of the driven one the lens sees. */
function valley(aspect: number, make = laurelgap) {
  const layout = make()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const ledges =
    layout.land === 'appalachian' ? new Bedrock(field, new Ways(field, graph)) : undefined
  const sight = new Sight(field, undefined, ledges)
  const trains = structuredClone(layout.trains)
  // Wintertal's second train waits in the yard, off the line of the first.
  for (const train of trains) if (!train.brake) train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = aspect
  rig.ledges = ledges
  rig.reset(field, true)
  const ride = {
    rig,
    field,
    graph,
    trains,
    on: 0,
    step(dt: number) {
      if (dt) stepTrains(graph, trains, dt)
      const train = trains[ride.on]
      const poses = trainPoses(graph, train)
      const eye = asV(poses[0].position).addScaledVector(Y, 3.3)
      rig.update(dt, field, graph, { train, pose: poses[0], eye })
      return poses
    },
    /** Metres of the train in the picture with nothing before them. */
    shown(poses: ReturnType<typeof trainPoses>) {
      let metres = 0
      for (const { vehicle, position, tangent } of poses)
        for (
          let along = 1 - STOCK[vehicle].length / 2;
          along < STOCK[vehicle].length / 2;
          along += 2
        ) {
          const mark = asV(position).addScaledVector(asV(tangent), along).addScaledVector(Y, 2.2)
          if (field.at(mark.x, mark.z) > mark.y) continue
          const { x, y, z } = mark.clone().project(rig.camera)
          const framed = Math.max(Math.abs(x), Math.abs(y), z) < 1
          if (framed && !sight.hides(mark, rig.camera.position)) metres += 2
        }
      return metres
    },
  }
  ride.step(0)
  return ride
}

for (const aspect of [1324 / 810, 540 / 960]) {
  test(`a train just chosen is in the first picture of Follow and Close-up, ${aspect.toFixed(2)}`, () => {
    for (const view of ['follow', 'macro'] as const) {
      const ride = valley(aspect)
      ride.rig.set(view, ride.field, true)
      for (let turn = 0; turn < 18; turn++) {
        for (let i = 0; i < 90; i++) ride.step(0.1)
        ride.on = 1 - ride.on
        const train = ride.trains[ride.on]
        for (let i = 0; i < 6; i++) {
          const shown = ride.shown(ride.step(1 / 30))
          const where = `${view}, ${train.name} on ${train.cursor.track}, picture ${i + 1}`
          assert.ok(ride.rig.inCab || shown >= 6, `${where}: ${shown} m of train`)
        }
      }
    }
  })

  for (const [make, on] of [
    [lichtensee, 0],
    [wintertal, 0],
    [laurelgap, 0],
    [laurelgap, 1],
  ] as const)
    test(`Close-up goes a whole lap with train ${on + 1} of ${make.name}, out of the rock, ${aspect.toFixed(2)}`, () => {
      const ride = valley(aspect, make)
      const train = ride.trains[on]
      ride.on = on
      ride.rig.set('macro', ride.field, true)
      let blind = 0,
        longest = 0,
        far = 0
      for (let i = 0; far < 1500; i++) {
        assert.ok(i < 6000, `only ${far.toFixed(0)} m`)
        const poses = ride.step(1 / 15)
        far += Math.abs(train.speed) / 15
        if (i % 3) continue
        const { x, y, z } = ride.rig.camera.position
        if (!ride.rig.inCab)
          assert.ok(y > ride.field.at(x, z) + 0.5, `at ${far.toFixed(0)} m: in the ground`)
        blind = ride.rig.inCab || ride.shown(poses) >= 6 ? 0 : blind + 0.2
        longest = Math.max(longest, blind)
      }
      // Only the Hemlock tunnel hides the whole of a train, for a moment.
      const most = make === laurelgap && on === 0 ? 3 : 1
      assert.ok(longest < most, `no train in the picture for ${longest.toFixed(1)} s`)
    })
}

test('Close-up keeps its train through a pinch, and lets it go for a spot in the scenery', () => {
  const ride = valley(1.6)
  const { rig } = ride
  rig.set('macro', ride.field, true)
  ride.step(1 / 30)
  const off = () => rig.subject.distanceTo(asV(ride.step(0)[0].position))
  // Two fingers on a phone always pan a little.
  rig.zoom(0.9)
  rig.pan(12, 8, 800)
  for (let i = 0; i < 90; i++) ride.step(1 / 30)
  assert.ok(off() < 12, `still with the engine, ${off().toFixed(0)} m off`)
  // A long drag lets go where the lens is, without a jump.
  const before = rig.camera.position.clone()
  for (let i = 0; i < 20; i++) rig.pan(60, 0, 800)
  ride.step(0)
  assert.ok(rig.camera.position.distanceTo(before) < 40)
  const spot = rig.subject.clone()
  for (let i = 0; i < 90; i++) ride.step(1 / 30)
  assert.ok(rig.subject.distanceTo(spot) < 0.01, 'the lens stays with the scenery')
  // Chosen again, it is back with the train, until a tap picks a spot.
  rig.set('macro', ride.field, true)
  ride.step(1 / 30)
  assert.ok(off() < 3)
  const house = v(40, 20, -150)
  rig.center(house)
  for (let i = 0; i < 30; i++) ride.step(1 / 30)
  assert.ok(rig.subject.distanceTo(house) < 0.01)
  // A train chosen from afar does not take the lens from what it studies.
  ride.on = 1
  ride.step(1 / 30)
  assert.ok(rig.subject.distanceTo(house) < 0.01)
})

for (const aspect of [1324 / 810, 540 / 960]) {
  test(`Close-up keeps clear of the masts and their arms all round Lichtensee, ${aspect.toFixed(2)}`, () => {
    const ride = valley(aspect, lichtensee)
    const { network } = ride.field.layout
    const sides = mastSides(network, ride.graph)
    // Each post, and the arms from it to the wire, as src/view/track.ts puts them up.
    const metal = network.tracks.flatMap((track) => {
      const { sample, length } = roadbed(ride.graph, track)
      return (sides.get(track.id) ?? []).flatMap((side, i, row) => {
        if (side == null) return []
        const t = sample((length * i) / row.length)
        const k = Math.sign(side)
        return [
          new Line3(at(t, side, 0), at(t, side, 6.5)),
          new Line3(at(t, side, 5.8), at(t, 0.27 * k, 6.19)),
          new Line3(at(t, side, 5.84), at(t, -0.02 * k, 5.1)),
        ]
      })
    })
    assert.ok(metal.length > 150)
    ride.rig.set('macro', ride.field, true)
    const spot = v()
    for (let i = 0, far = 0; far < 1500; i++) {
      ride.step(1 / 30)
      far += Math.abs(ride.trains[0].speed) / 30
      if (ride.rig.inCab || !i) continue
      const lens = ride.rig.camera.position
      for (const bar of metal) {
        const gap = bar.closestPointToPoint(lens, true, spot).distanceTo(lens)
        assert.ok(gap > 1.3, `at ${far.toFixed(0)} m the lens is ${gap.toFixed(2)} m from a mast`)
      }
    }
  })

  test(`no pier of Wintertal comes before the engine in Follow or Close-up, ${aspect.toFixed(2)}`, () => {
    let stone: ReturnType<typeof stonework> | undefined
    for (const view of ['follow', 'macro'] as const) {
      const ride = valley(aspect, wintertal)
      stone ??= stonework(ride.field, ride.graph)
      ride.rig.set(view, ride.field, true)
      const under = new Set<string>()
      for (let i = 0, far = 0; far < 1400; i++) {
        const [engine] = ride.step(1 / 30)
        far += Math.abs(ride.trains[0].speed) / 30
        if (ride.rig.inCab || !i || i % 3) continue
        under.add(ride.trains[0].cursor.track)
        for (const along of [-4, 0, 4]) {
          const mark = asV(engine.position).addScaledVector(asV(engine.tangent), along)
          const gap = stone.hit(mark.addScaledVector(Y, 2.4), ride.rig.camera.position)
          assert.equal(gap, Infinity, `${view}, at ${far.toFixed(0)} m: stone hides the engine`)
        }
      }
      assert.ok(under.has('underpass'))
    }
  })

  test(`Close-up cuts from mouth to mouth of the Hemlock tunnel, ${aspect.toFixed(2)}`, () => {
    const ride = valley(aspect)
    const { rig, graph } = ride
    const train = ride.trains[0]
    train.cursor = graph.offset({ track: 'hemlock-tunnel', s: 0, dir: 1 }, -40)
    rig.set('macro', ride.field, true)
    const prior = v()
    let cuts = 0,
      blind = 0,
      longest = 0
    for (let i = 0; i < 30 * 22; i++) {
      const poses = ride.step(1 / 30)
      assert.equal(rig.inCab, false)
      const { position } = rig.camera
      if (i && position.distanceTo(prior) > 20) cuts++
      prior.copy(position)
      const seen = ride.shown(poses) >= 2
      const down = -rig.camera.getWorldDirection(v()).y
      const when = `after ${(i / 30).toFixed(1)} s`
      assert.ok(seen || down < 0.75, `${when} it looks down at nothing but grass, ${down}`)
      blind = seen ? 0 : blind + 1 / 30
      longest = Math.max(longest, blind)
    }
    assert.ok(train.cursor.track !== 'hemlock-tunnel', 'the train is through')
    assert.equal(cuts, 1)
    assert.ok(longest < 2.5, `no train in the picture for ${longest.toFixed(1)} s`)
  })
}
