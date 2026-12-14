import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { Cameras } from '../src/view/cameras.ts'
import { asV, v } from '../src/view/parts.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'

for (const make of [lichtensee, wintertal]) {
  test(`${make.name} chase lens clears the terrain for a full circuit`, () => {
    const layout = make()
    const graph = new RailGraph(layout.network)
    const field = new Field(layout, graph)
    const alpine = layout.land === 'alpine'
    if (alpine) plantValley(layout, field)
    const train = layout.trains[0]
    train.speed = alpine ? 18 : 14
    train.throttle = train.speed / (alpine ? 21 : 16)
    const rig = new Cameras()
    rig.camera.aspect = 1.6
    rig.reset(field, true)
    const pose0 = trainPoses(graph, train)[0]
    const first = asV(pose0.position)
    let far = false,
      returned = false,
      covered = 0
    const prior = v()
    for (let i = 0; i < (alpine ? 65 : 105) * 30; i++) {
      stepTrains(graph, layout.trains, 1 / 30)
      const pose = trainPoses(graph, train)[0],
        eye = asV(pose.position).add(v(0, 3, 0))
      const inCab = rig.inCab
      rig.update(1 / 30, field, graph, { pose, train, eye })
      const p = rig.camera.position
      if (eye.distanceTo(first) > 190) far = true
      if (far && eye.distanceTo(first) < 4) returned = true
      if (rig.inCab) {
        assert.equal(p.distanceTo(eye), 0)
        covered++
        continue
      }
      if (i && !inCab) assert.ok(p.distanceTo(prior) < 4.5, `Lens jump on ${train.cursor.track}`)
      prior.copy(p)
      const projection = eye.clone().project(rig.camera)
      assert.ok(Math.abs(projection.x) < 0.85 && Math.abs(projection.y) < 0.85 && projection.z < 1)
      for (let j = 1; j <= 32; j++) {
        const sample = eye.clone().lerp(p, j / 32)
        assert.ok(
          sample.y > field.at(sample.x, sample.z),
          `Broken sightline at ${train.cursor.track} ${train.cursor.s}`,
        )
      }
    }
    assert.ok(covered > 35 && returned)
  })
}

test('rotating the screen refits the whole board and respects a manual close framing', () => {
  const layout = lichtensee()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  for (const build of [true, false]) {
    const lens = new Cameras()
    lens.camera.aspect = 1.65
    if (build) lens.build(field)
    else lens.set('overview', field, true)
    lens.update(1, field, graph)
    const wide = lens.range
    lens.camera.aspect = 390 / 844
    lens.update(1, field, graph)
    assert.ok(lens.range > wide)
    for (const x of [-layout.width / 2, layout.width / 2]) {
      for (const z of [-layout.depth / 2, layout.depth / 2]) {
        const point = v(x, field.at(x, z), z).project(lens.camera)
        assert.ok(Math.abs(point.x) < 1 && Math.abs(point.y) < 1, JSON.stringify(point))
      }
    }
    lens.camera.aspect = 1.65
    lens.update(1, field, graph)
    assert.equal(lens.range, wide)
    lens.zoom(0.42)
    lens.camera.aspect = 390 / 844
    lens.update(1, field, graph)
    assert.equal(lens.range, wide * 0.42)
  }
})
