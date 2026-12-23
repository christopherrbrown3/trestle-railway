import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { Cameras } from '../src/view/cameras.ts'
import { asV, v, Y } from '../src/view/parts.ts'
import { EVENING } from '../src/view/sky.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { random } from '../src/world/math.ts'
import { wintertal } from '../src/world/wintertal.ts'

test('the opening viaduct ride keeps conifer tips off the nose and side lettering', () => {
  const layout = lichtensee()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  plantValley(layout, field)
  const trees = layout.pieces
    .filter((p) => p.kind === 'pine' || p.kind === 'larch')
    .map((p) => ({
      ...p,
      top: field.at(p.x, p.z) + p.lift + (0.8 + random(p.seed)() * 0.44) * p.scale * 10.4,
    }))
  for (const aspect of [390 / 844, 820 / 1180, 1366 / 850]) {
    const rig = new Cameras()
    rig.camera.aspect = aspect
    rig.reset(field, true)
    const train = structuredClone(layout.trains[0])
    for (let d = 0; d <= 48; d++) {
      if (d) stepTrains(graph, [train], 1 / train.speed)
      const pose = trainPoses(graph, train)[0]
      rig.update(d ? 1 / train.speed : 0, field, graph, { train, pose, eye: v() })
      const along = asV(pose.tangent)
      const right = along.clone().cross(Y)
      for (const [x, z] of [
        [0, 1.45],
        [5.6, 0],
        [-4.8, 1.4],
      ]) {
        const mark = asV(pose.position).addScaledVector(along, x).addScaledVector(right, z)
        mark.y += 1.8
        const ray = rig.camera.position.clone().sub(mark)
        for (const p of trees) {
          const dx = p.x - mark.x,
            dz = p.z - mark.z
          const u = (dx * ray.x + dz * ray.z) / (ray.x * ray.x + ray.z * ray.z)
          if (u <= 0 || u >= 1 || Math.hypot(dx - u * ray.x, dz - u * ray.z) >= p.scale) continue
          assert.ok(mark.y + u * ray.y >= p.top, `${p.id} crosses the locomotive at ${d} m`)
        }
      }
    }
  }
})

test('both cab lenses show the speedometer above the desk and reset when hidden', () => {
  for (const make of [lichtensee, wintertal]) {
    const layout = make()
    const graph = new RailGraph(layout.network)
    const field = new Field(layout, graph)
    const train = layout.trains[0]
    const pose = { ...trainPoses(graph, train)[0], tangent: v(1, 0, 0) }
    // Eye and panel origins from tools/stock/{electric,diesel}.py, in cab coordinates.
    const electric = pose.vehicle === 'electric'
    const eye = electric ? v(4.287, 2.726, 0.48) : v(1.66, 2.972, 0.48)
    const bottom = electric ? v(5.084, 2.283, 0.388) : v(2.45, 2.562, 0.388)
    // Lowest point of the large raked ring in instruments.py.
    bottom.addScaledVector(v(0.392, 0.92, 0), -0.116 * 1.081)
    bottom.addScaledVector(v(-0.92, 0.392, 0), 0.007)
    bottom.z += 0.059
    for (const [w, h, reserved] of [
      [844, 390, 76],
      [1366, 850, 120],
      [390, 844, 116],
    ]) {
      const rig = new Cameras()
      rig.camera.aspect = w / h
      rig.set('cab', field, true)
      const project = (inset: number) => {
        rig.cabInset = inset
        rig.update(1 / 60, field, graph, { train, pose, eye })
        return (h * (1 - bottom.clone().project(rig.camera).y)) / 2
      }
      const hidden = project(0)
      const visible = project((reserved + 14) / h)
      assert.ok(visible < h - reserved - 5, `${w} × ${h} ${pose.vehicle} at ${visible}`)
      assert.equal(project(0), hidden)
    }
  }
})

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

test('following an Appalachian train starts on the side the low sun lights, and stays put after', () => {
  for (const make of [laurelgap, lichtensee]) {
    const layout = make()
    const graph = new RailGraph(layout.network)
    const field = new Field(layout, graph)
    for (const train of layout.trains) {
      const pose = trainPoses(graph, train)[0]
      const sides = [1, -1].map((way) => {
        const tangent = asV(pose.tangent).multiplyScalar(way)
        const rig = new Cameras()
        rig.reset(field, true)
        const subject = { train, pose: { ...pose, tangent }, eye: v() }
        rig.update(0, field, graph, subject)
        const lit = () => {
          const off = rig.camera.position.clone().sub(asV(pose.position))
          return off.x * EVENING.x + off.z * EVENING.z > 0
        }
        const first = lit()
        for (let i = 0; i < 30; i++) rig.update(1 / 30, field, graph, subject)
        assert.equal(lit(), first, 'the lens does not change sides by itself')
        return first
      })
      if (layout.land === 'appalachian') assert.deepEqual(sides, [true, true], train.id)
      else assert.notEqual(sides[0], sides[1], 'elsewhere the lens keeps to one side of the train')
    }
  }
})
