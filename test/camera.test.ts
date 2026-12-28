import assert from 'node:assert/strict'
import test from 'node:test'
import type { Vector3 } from 'three'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { Cameras, type View } from '../src/view/cameras.ts'
import { asV, v, Y } from '../src/view/parts.ts'
import { planting, SHRUBS } from '../src/view/planting.ts'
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

test('the woods of Laurel Gap leave both trains in sight all the way round, in every view', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const plants = planting(field, layout.pieces)
  assert.ok(plants.length < 4000, `${plants.length} plants`)
  /** Whether a crown or a trunk stands between a mark and the lens. */
  const hidden = (from: Vector3, to: Vector3) => {
    const ray = to.clone().sub(from)
    const flat = ray.x * ray.x + ray.z * ray.z
    return plants.some(({ x, y, z, radius, height, species }) => {
      const dx = x - from.x,
        dz = z - from.z
      const u = Math.min(1, Math.max(0, (dx * ray.x + dz * ray.z) / flat))
      const off = Math.hypot(dx - u * ray.x, dz - u * ray.z)
      if (off > radius) return false
      const shrub = SHRUBS.has(species)
      const middle = y + height * (shrub ? 0.4 : 0.6)
      const at = from.y + u * ray.y
      if (off < 0.35 && at > y && at < middle) return true
      // The crown as an egg, flattened to a unit ball round its middle.
      const tall = height * (shrub ? 0.6 : 0.42)
      const a = v(-dx / radius, (from.y - middle) / tall, -dz / radius)
      const way = v(ray.x / radius, ray.y / tall, ray.z / radius)
      const near = Math.min(1, Math.max(0, -a.dot(way) / way.lengthSq()))
      return a.addScaledVector(way, near).length() < 1
    })
  }
  const covered = (from: Vector3, to: Vector3) => {
    const steps = Math.floor(from.distanceTo(to) / 2)
    return Array.from({ length: steps }, (_, i) => from.clone().lerp(to, (i + 0.7) / steps)).some(
      ({ x, y, z }) => Math.abs(x) < 300 && Math.abs(z) < 210 && field.at(x, z) > y + 0.1,
    )
  }
  for (const aspect of [1680 / 871, 390 / 844])
    for (const start of layout.trains)
      for (const view of ['follow', 'trackside', 'overview', 'cab'] as const satisfies View[]) {
        const train = structuredClone(start)
        train.throttle = 0.5
        const rig = new Cameras()
        rig.camera.aspect = aspect
        rig.reset(field, true)
        rig.set(view, field, true)
        let marks = 0,
          lost = 0,
          far = 0
        for (let step = 0; far < 1500 && step < 1500; step++) {
          if (step) stepTrains(graph, [train], 0.25)
          far += Math.abs(train.speed) * 0.25
          const poses = trainPoses(graph, train)
          const along = asV(poses[0].tangent)
          const eye = asV(poses[0].position).addScaledVector(Y, 3.3)
          rig.update(step ? 0.25 : 0, field, graph, { train, pose: poses[0], eye })
          if (step % 6) continue
          const lens = rig.camera.position
          // From the cab, what counts is the line ahead.
          const found =
            view === 'cab'
              ? [20, 40, 60].map((d) =>
                  asV(graph.sample(graph.offset(train.cursor, d)).position).addScaledVector(Y, 0.3),
                )
              : poses.map((p) => asV(p.position).addScaledVector(Y, 2.6))
          const shown = found.filter((mark) => {
            const { x, y, z } = mark.clone().project(rig.camera)
            return Math.max(Math.abs(x), Math.abs(y), z) < 1 && !covered(mark, lens)
          })
          const blocked = shown.filter((mark) => hidden(mark, lens)).length
          marks += shown.length
          lost += blocked
          const where = `${start.name}, ${view} at ${Math.round(far)} m towards ${along.x.toFixed(1)}`
          assert.ok(blocked <= Math.max(1, shown.length / 2), `${where}: ${blocked}/${shown.length}`)
        }
        assert.ok(far >= 1500, `${start.name}, ${view}: only ${far} m`)
        assert.ok(marks > 60, `${start.name}, ${view}: only ${marks} marks`)
        assert.ok(lost / marks < 0.03, `${start.name}, ${view}: ${lost} of ${marks} hidden`)
      }
})

test('the overview of Laurel Gap takes in the whole board and shows the sunlit face of the viaduct', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const plants = planting(field, layout.pieces)
  const { length } = graph.span('viaduct')
  for (const aspect of [1.2, 1.6, 1680 / 871, 2.4]) {
    const rig = new Cameras()
    rig.camera.aspect = aspect
    rig.set('overview', field, true)
    rig.update(1, field, graph)
    const lens = rig.camera.position
    for (const x of [-layout.width / 2, layout.width / 2])
      for (const z of [-layout.depth / 2, layout.depth / 2])
        for (const y of [0, field.at(x, z) + 20]) {
          const p = v(x, y, z).project(rig.camera)
          assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1, `${aspect}: ${x}, ${y}, ${z}`)
        }
    let hidden = 0
    const marks = Array.from({ length: 40 }, (_, i) => {
      const at = graph.sample({ track: 'viaduct', s: ((i + 0.5) / 40) * length, dir: 1 })
      return { foot: asV(at.position).addScaledVector(Y, -12), tangent: asV(at.tangent) }
    })
    for (const { foot, tangent } of marks) {
      const face = tangent.clone().cross(Y)
      const ray = lens.clone().sub(foot)
      // The lens and the sun stand on the same side of the bridge.
      assert.ok(face.dot(ray) * (face.x * EVENING.x + face.z * EVENING.z) > 0)
      const flat = ray.x ** 2 + ray.z ** 2
      const blocked = plants.some(({ x, y, z, radius, height }) => {
        const u = ((x - foot.x) * ray.x + (z - foot.z) * ray.z) / flat
        if (u <= 0 || u > 1) return false
        const off = Math.hypot(x - foot.x - u * ray.x, z - foot.z - u * ray.z)
        return off < radius && foot.y + u * ray.y < y + height * Math.sqrt(1 - (off / radius) ** 2)
      })
      if (blocked) hidden++
    }
    assert.ok(hidden <= 4, `${aspect}: ${hidden} of 40 places on the towers hidden`)
  }
})

test('the overview of an Appalachian board keeps land its owner has raised or dug in the picture', () => {
  for (const [width, depth] of [
    [160, 120],
    [600, 420],
  ])
    for (const [sx, sz] of [
      [0.45, 0.45],
      [-0.45, 0.45],
      [0.45, -0.45],
      [-0.45, -0.45],
      [0, 0],
    ])
      for (const target of [100, -60]) {
        const layout = { ...lichtensee(), land: 'appalachian' as const, width, depth }
        layout.network = { nodes: [], tracks: [], switches: {} }
        layout.trains = []
        layout.pieces = []
        layout.strokes = [{ x: width * sx, z: depth * sz, radius: 24, target, delta: 0 }]
        const graph = new RailGraph(layout.network)
        const field = new Field(layout, graph)
        const { x, z } = layout.strokes[0]
        if (target > 0) assert.ok(field.at(x, z) > 60, `the hill stands ${field.at(x, z)} m high`)
        for (const aspect of [0.9, 1.2, 1680 / 871, 2.4]) {
          const rig = new Cameras()
          rig.camera.aspect = aspect
          rig.set('overview', field, true)
          rig.update(1, field, graph)
          for (let i = -width / 2; i <= width / 2; i += 4)
            for (let j = -depth / 2; j <= depth / 2; j += 4) {
              const p = v(i, field.at(i, j), j).project(rig.camera)
              const where = `${width} m board, ${target} m at ${x}, ${z}, shape ${aspect}`
              assert.ok(Math.max(Math.abs(p.x), Math.abs(p.y)) < 1, `${where}: ${i}, ${j}`)
            }
        }
      }
})
