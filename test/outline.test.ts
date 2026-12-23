import assert from 'node:assert/strict'
import test from 'node:test'
import { addRail } from '../src/build/rail-tools.ts'
import { lengthCentre, trainAt } from '../src/editor/pick.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { type Point, RailGraph, trainPoses } from '../src/rail/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'

// The Northern's origin sits 0.26 m behind its length centre (plan 2.1), so its editor
// outline and tap-to-pick box shift with the centre. A Swiss car carries no offset and
// keeps its box where it was.

/** A straight line with a Northern and its tender ahead and a Swiss coach behind. */
function board() {
  const layout = emptyLayout()
  const { tracks } = addRail(
    layout,
    { kind: 'free', point: { x: -100, y: 5.51, z: 0 } },
    { kind: 'free', point: { x: 100, y: 5.51, z: 0 } },
  )
  const graph = new RailGraph(layout.network)
  placeTrain(
    layout,
    { track: tracks[0], s: 150, dir: 1 },
    {
      vehicles: ['northern', 'northerntender'],
    },
  )
  placeTrain(layout, { track: tracks[0], s: 40, dir: 1 }, { vehicles: ['coach'] })
  return { layout, graph }
}

test('the length centre sits offset behind the pivot midpoint of the Northern alone', () => {
  const { layout, graph } = board()
  const [engine, tender] = trainPoses(graph, layout.trains[0])
  const [coach] = trainPoses(graph, layout.trains[1])
  // The cursor marks the centre of the locomotive, so the centre sits on the rails at s.
  const centre = lengthCentre(engine)
  assert.ok(Math.abs(centre.x - 50) < 1e-9, 'the centre sits on the cursor')
  assert.equal(centre.y, engine.position.y)
  assert.equal(centre.z, engine.position.z)
  // The origin sits 0.26 m behind the centre, and the outline runs about the centre.
  assert.ok(Math.abs(engine.position.x - 49.74) < 1e-9, 'the origin sits 0.26 m behind it')
  // The tender and the Swiss coach carry no offset: their centre is their origin.
  assert.deepEqual(lengthCentre(tender), tender.position)
  assert.deepEqual(lengthCentre(coach), coach.position)
})

test('the tap-to-pick box ends at the length centre plus half the length', () => {
  const { layout, graph } = board()
  // A plan view at forty pixels per metre, with a small reach so a tap has to fall
  // inside the box to count.
  const project = (p: Point) => ({ x: 500 + p.x * 40, y: 500 + p.z * 40, visible: true })
  const at = (x: number, z: number) => trainAt(layout, graph, project, 500 + x * 40, 500 + z * 40, 2)
  const engine = layout.trains[0].id
  const coach = layout.trains[1].id
  // The Northern's box runs to its nose, 0.26 m past the pivot midpoint it used to
  // end at, so a tap between the two ends counts now.
  assert.equal(at(59.5, 0), engine)
  assert.equal(at(59.8, 0), undefined)
  // The Swiss coach keeps its box about its origin, unchanged.
  assert.equal(at(-52.6, 0), coach)
  assert.equal(at(-67.4, 0), coach)
  assert.equal(at(-51.5, 0), undefined)
})
