import assert from 'node:assert/strict'
import test from 'node:test'
import type { Vector3 } from 'three'
import { RailGraph, stepTrains, trainPoses } from '../src/rail/index.ts'
import { STOCK } from '../src/rail/types.ts'
import { Bedrock, type Block } from '../src/view/bedrock.ts'
import { Cameras, type View } from '../src/view/cameras.ts'
import { Cover, spread } from '../src/view/cover.ts'
import { Crags } from '../src/view/crags.ts'
import { clusterGeometry } from '../src/view/forest.ts'
import { asV, v, Y } from '../src/view/parts.ts'
import { planting, SHRUBS } from '../src/view/planting.ts'
import { cellsOf } from '../src/view/scatter.ts'
import { CLIMB, Sight } from '../src/view/sight.ts'
import { EVENING } from '../src/view/sky.ts'
import { Ways } from '../src/view/ways.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { PI, random } from '../src/world/math.ts'
import type { Layout } from '../src/world/types.ts'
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
  assert.ok(plants.length < 4250, `${plants.length} plants`)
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

/** The engine of a train as three points along its boiler. */
function boiler(pose: { position: { x: number; y: number; z: number }; tangent: Vector3 | object }) {
  const along = asV(pose.tangent as Vector3)
  return [-6, 0, 6].map((d) => ({
    point: asV(pose.position as Vector3)
      .addScaledVector(along, d)
      .addScaledVector(Y, 2.2),
    weight: 1,
  }))
}

for (const view of ['follow', 'trackside'] as const)
  test(`trees a player plants across the ${view} lens move it, not the train out of sight`, () => {
    const layout = laurelgap()
    const graph = new RailGraph(layout.network)
    // The coal train opens on open ground, where a tree can stand taller than the line.
    const train = layout.trains[1]
    const pose = trainPoses(graph, train)[0]
    const look = () => {
      const field = new Field(layout, graph)
      const rig = new Cameras()
      rig.camera.aspect = 1.6
      rig.reset(field, true)
      rig.set(view, field, true)
      rig.update(0, field, graph, { train, pose, eye: v() })
      return { field, lens: rig.camera.position.clone() }
    }
    const open = look().lens
    // A chase lens watches the engine. A lineside post watches the line it is about to pass.
    const ahead = view === 'trackside' ? 18 + Math.abs(train.speed) * 2.45 : 0
    const watched = graph.sample(graph.offset(train.cursor, ahead))
    // A screen of oaks two thirds of the way from there to where the lens stood.
    const engine = asV(watched.position)
    const across = open.clone().sub(engine).cross(Y).normalize()
    for (let i = -3; i <= 3; i++) {
      const { x, z } = engine
        .clone()
        .lerp(open, 0.55)
        .addScaledVector(across, i * 4)
      layout.pieces.push({
        id: `screen${i}`,
        kind: 'oak',
        x,
        z,
        yaw: 0,
        scale: 1.3,
        seed: 7 + i,
        lift: 0,
      })
    }
    const { field, lens } = look()
    const sight = new Sight(field)
    const marks = boiler(watched)
    assert.ok(sight.hidden(marks, open) > 0.6, 'the screen hides the engine from the old place')
    assert.ok(sight.hidden(marks, lens) < 0.35, `${sight.hidden(marks, lens)} hidden`)
    assert.ok(!sight.cover.crowds(lens), 'and the lens is not among its leaves')
  })

// How much of a lap each train may spend with the lens steeply above it, straight off its nose,
// and with an end of the engine out of the picture. An upright screen is too narrow for the whole
// engine except from near its nose. Each limit is below what the lens did before it kept low.
for (const [shape, aspect, limits] of [
  [
    'wide',
    1.6,
    [
      { high: 0.04, endOn: 0.15, cropped: 0.052 },
      { high: 0.012, endOn: 1, cropped: 0.01 },
    ],
  ],
  [
    'upright',
    390 / 844,
    [
      { high: 0.025, endOn: 1, cropped: 0.65 },
      { high: 0.02, endOn: 1, cropped: 0.55 },
    ],
  ],
] as const)
  test(`on ${shape} screens Follow in Laurel Gap keeps low, steady and the engine in the picture`, (t) => {
    const looks = t.mock.method(Sight.prototype, 'clearance').mock
    const layout = laurelgap()
    const graph = new RailGraph(layout.network)
    const field = new Field(layout, graph)
    for (const [n, start] of layout.trains.entries()) {
      const train = structuredClone(start)
      train.throttle = 0.5
      const half = STOCK[train.vehicles[0]].length / 2
      const rig = new Cameras()
      const { camera } = rig
      camera.aspect = aspect
      rig.reset(field, true)
      let frames = 0,
        steep = 0,
        high = 0,
        endOn = 0,
        cropped = 0,
        wasCab = false
      const prior = v()
      for (let i = 0; i < 160 * 30; i++) {
        if (i) stepTrains(graph, [train], 1 / 30)
        const pose = trainPoses(graph, train)[0]
        looks.resetCalls()
        rig.update(i ? 1 / 30 : 0, field, graph, { train, pose, eye: v() })
        // A look all round is shared out over the frames, so none of them stutters.
        if (i) assert.ok(looks.callCount() < 700, `${looks.callCount()} looks in a frame`)
        const lens = camera.position
        if (i && !rig.inCab && !wasCab)
          assert.ok(lens.distanceTo(prior) < 4.5, `Lens jump on ${train.cursor.track}`)
        prior.copy(lens)
        wasCab = rig.inCab
        if (rig.inCab) continue
        const at = asV(pose.position)
        const along = asV(pose.tangent)
        const off = lens.clone().sub(at)
        const flat = Math.hypot(off.x, off.z)
        const tilt = Math.atan2(off.y - 1.85, flat)
        frames++
        if (Math.abs(off.x * along.x + off.z * along.z) > Math.cos(Math.PI / 6) * flat) endOn++
        if (tilt > CLIMB + 0.09) steep++
        if (tilt > 0.66) high++
        camera.updateMatrixWorld()
        const whole = [-half, half].every((d) => {
          const { x, y } = at.clone().addScaledVector(along, d).addScaledVector(Y, 2).project(camera)
          return Math.abs(x) < 1 && Math.abs(y) < 1
        })
        if (!whole) cropped++
      }
      const most = limits[n]
      const told = (what: string, count: number) => `${start.name}: ${count} of ${frames} ${what}`
      t.diagnostic([steep, high, endOn, cropped].map((c) => (c / frames).toFixed(3)).join(' '))
      assert.ok(steep / frames < 0.01, told('from overhead', steep))
      assert.ok(high / frames < most.high, told('from above', high))
      // More than a third of the lap used to be a nose before a dark boiler.
      assert.ok(endOn / frames < most.endOn, told('from ahead', endOn))
      assert.ok(cropped / frames < most.cropped, told('with an end cut off', cropped))
    }
  })

test('a player who looks along the train in Follow keeps that view', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const [train] = layout.trains
  const rig = new Cameras()
  rig.camera.aspect = 1.6
  rig.reset(field, true)
  const angle = () => {
    stepTrains(graph, [train], 1 / 30)
    const pose = trainPoses(graph, train)[0]
    rig.update(1 / 30, field, graph, { train, pose, eye: v() })
    return rig.camera.position.clone().sub(asV(pose.position)).setY(0).angleTo(asV(pose.tangent))
  }
  // Drag the lens round to the nose, whichever side of the train the sun put it on.
  const side = angle()
  rig.turn(-162, 0)
  if (angle() > side) rig.turn(324, 0)
  for (let i = 0; i < 30; i++) angle()
  for (let i = 0; i < 90; i++) assert.ok(angle() < 0.45, `the lens left the nose after ${i} frames`)
})

test('the Northern’s driver leans out to the side window, and a light engine keeps the seat in a tunnel', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const train = layout.trains[0]
  const pose = trainPoses(graph, train)[0]
  assert.equal(pose.vehicle, 'northern')
  const eye = asV(pose.position).add(v(0, 3.79, 0))
  const rig = new Cameras()
  rig.set('cab', field, true)
  rig.update(0, field, graph, { train, pose, eye })
  const right = asV(pose.tangent).cross(Y).normalize()
  const lean = rig.camera.position.clone().sub(eye)
  assert.ok(lean.dot(right) > 0.25 && lean.dot(right) < 0.45, `${lean.dot(right)} m outboard`)
  const tunnel = layout.network.tracks.find((t) => t.structure === 'tunnel')
  assert.ok(tunnel)
  train.cursor = { track: tunnel.id, s: graph.length(tunnel.id) / 2, dir: 1 }
  // An engine without its coaches would be out of sight the whole way, so Follow takes the seat.
  train.vehicles = train.vehicles.slice(0, 2)
  rig.set('follow', field, true)
  rig.update(0, field, graph, { train, pose, eye })
  assert.ok(rig.inCab)
  assert.ok(rig.camera.position.distanceTo(eye) < 1e-6)
})

/** Whether a line passes through the sandstone as laid, sampled along its length. */
function quarried(layout: Layout, field: Field, graph: RailGraph) {
  const rock = new Bedrock(field, new Ways(field, graph))
  const cells = new Map<string, Block[]>()
  for (const [x, z] of cellsOf(layout.width, layout.depth, 16))
    for (const b of rock.blocks(x, z, 16))
      for (let i = Math.floor((b.x - 8) / 8); i <= (b.x + 8) / 8; i++)
        for (let j = Math.floor((b.z - 8) / 8); j <= (b.z + 8) / 8; j++) {
          const cell = cells.get(`${i},${j}`)
          if (cell) cell.push(b)
          else cells.set(`${i},${j}`, [b])
        }
  const inside = ({ x, y, z }: Vector3) =>
    !!cells.get(`${Math.floor(x / 8)},${Math.floor(z / 8)}`)?.some((b) => {
      const dx = x - b.x,
        dz = z - b.z
      const back = -(dx * Math.sin(b.yaw) + dz * Math.cos(b.yaw))
      return (
        y > b.y &&
        y < b.y + b.height &&
        back > 0 &&
        back < b.depth &&
        Math.abs(dx * Math.cos(b.yaw) - dz * Math.sin(b.yaw)) < b.width / 2
      )
    })
  const at = v()
  return {
    rock,
    hides(mark: Vector3, lens: Vector3) {
      const length = mark.distanceTo(lens)
      for (let d = 0.5; d < length; d += 0.4)
        if (inside(at.lerpVectors(mark, lens, d / length))) return true
      return false
    },
  }
}

for (const view of ['follow', 'trackside'] as const)
  test(`round a whole lap of Laurel Gap the sandstone of the cuts leaves the engine in sight in ${view}`, () => {
    const layout = laurelgap()
    const graph = new RailGraph(layout.network)
    const field = new Field(layout, graph)
    const stone = quarried(layout, field, graph)
    for (const start of layout.trains) {
      const train = structuredClone(start)
      train.throttle = 0.5
      const rig = new Cameras()
      rig.camera.aspect = 1.6
      rig.ledges = stone.rock
      rig.reset(field, true)
      rig.set(view, field, true)
      let seen = 0,
        lost = 0,
        unseen = 0,
        far = 0
      for (let i = 0; far < 2000 && i < 30000; i++) {
        if (i) stepTrains(graph, [train], 1 / 30)
        far += Math.abs(train.speed) / 30
        const pose = trainPoses(graph, train)[0]
        const target = { train, pose, eye: asV(pose.position).addScaledVector(Y, 3) }
        rig.update(i ? 1 / 30 : 0, field, graph, target)
        const tunnel = graph.span(train.cursor.track).track.structure === 'tunnel'
        if (rig.inCab || tunnel || i % 6) continue
        seen++
        const engine = asV(pose.position).addScaledVector(Y, 2.2)
        if (!stone.hides(engine, rig.camera.position)) continue
        lost++
        // The camera may be on its way round a ledge. It may not take one for open air.
        const { sight } = rig as unknown as { sight: Sight }
        if (!sight.hides(engine, rig.camera.position)) unseen++
      }
      assert.ok(seen > 500, `${start.name}: only ${seen} looks`)
      assert.equal(unseen, 0, `${start.name}, ${view}: ledges the camera does not know of`)
      assert.ok(lost / seen < 0.02, `${start.name}, ${view}: ledges hide ${lost} of ${seen}`)
    }
  })

test('a lineside post for the coal train looks over the grass on a bank and stands clear of every line', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const ways = new Ways(field, graph)
  const { rock } = quarried(layout, field, graph)
  const train = structuredClone(layout.trains[1])
  train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = 1.6
  rig.ledges = rock
  rig.reset(field, true)
  let seen = 0,
    lost = 0,
    far = 0
  for (let i = 0; far < 2000 && i < 30000; i++) {
    // A fresh post every four seconds.
    if (i % 120 === 0) rig.set('trackside', field, true)
    if (i) stepTrains(graph, [train], 1 / 30)
    far += Math.abs(train.speed) / 30
    const pose = trainPoses(graph, train)[0]
    rig.update(i ? 1 / 30 : 0, field, graph, { train, pose, eye: asV(pose.position) })
    if (rig.inCab || i % 6 || graph.span(train.cursor.track).track.structure === 'tunnel') continue
    seen++
    const engine = asV(pose.position).addScaledVector(Y, 1.8)
    const spot = engine.clone()
    const lens = rig.camera.position
    assert.ok(ways.gap(lens.x, lens.y, lens.z) > 4, `a train would run through ${lens.toArray()}`)
    const length = engine.distanceTo(lens)
    for (let d = 3.5; d < length - 0.5; d += 0.5) {
      spot.lerpVectors(engine, lens, d / length)
      if (field.at(spot.x, spot.z) + 0.7 < spot.y) continue
      lost++
      break
    }
  }
  assert.ok(seen > 1000, `only ${seen} looks`)
  assert.ok(lost / seen < 0.01, `grass and soil hide ${lost} of ${seen}`)
})

test('Follow keeps the diesel in sight from its roof down to the rail', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const stone = quarried(layout, field, graph)
  const train = structuredClone(layout.trains[1])
  assert.equal(train.vehicles[0], 'widecab')
  train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = 1.6
  rig.ledges = stone.rock
  rig.reset(field, true)
  const half = STOCK.widecab.length / 2 - 1.5
  let looks = 0,
    wheels = 0,
    yard = 0
  for (let i = 0, far = 0; far < 1200; i++) {
    if (i) stepTrains(graph, [train], 1 / 30)
    far += Math.abs(train.speed) / 30
    const pose = trainPoses(graph, train)[0]
    rig.update(i ? 1 / 30 : 0, field, graph, { train, pose, eye: v() })
    if (rig.inCab || i % 10) continue
    looks++
    const { sight } = rig as unknown as { sight: Sight }
    const at = asV(pose.position)
    const hidden = [-half, 0, half].filter((along) => {
      const wheel = at.clone().addScaledVector(asV(pose.tangent), along).addScaledVector(Y, 0.4)
      return sight.hides(wheel, rig.camera.position)
    }).length
    wheels += hidden / 3
    // Above the coal yard a boulder used to fill the picture from the rail to the cab windows.
    if (Math.hypot(at.x - 223, at.z + 121) < 12) yard += hidden
  }
  assert.ok(looks > 300, `only ${looks} looks`)
  assert.ok(
    wheels / looks < 0.08,
    `the wheels are hidden ${((100 * wheels) / looks).toFixed(0)} % of the way`,
  )
  assert.equal(yard, 0, 'nothing stands before the engine above the coal yard')
})

/** The Limited at the Hemlock tunnel, under Follow, `at` metres past the mouth it goes in by. */
function hemlock(at: number, aspect = 1.78) {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const train = structuredClone(layout.trains[0])
  const mouth = { track: 'hemlock-tunnel', s: 0, dir: 1 as const }
  const length = graph.length(mouth.track)
  train.cursor = graph.offset(mouth, at)
  train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = aspect
  rig.reset(field, true)
  const prior = v()
  let blind = 0,
    left = 0
  const state = {
    train,
    length,
    /** Metres past the mouth. */
    at: () => {
      const { track, s } = train.cursor
      return track === 'ridgeway' ? s - graph.length(track) : track === mouth.track ? s : length + s
    },
    /** The longest the lens has stood outside with no train in its picture, in seconds. */
    longest: 0,
    /** Flights over the ridge, and frames in the cab. */
    flights: 0,
    cab: 0,
    level: Infinity,
    run(seconds: number, each?: () => boolean | undefined) {
      const { camera } = rig
      let inCab = rig.inCab
      for (let i = 0; i < seconds * 30; i++) {
        if (each?.()) return
        stepTrains(graph, [train], 1 / 30)
        const poses = trainPoses(graph, train)
        rig.update(1 / 30, field, graph, { train, pose: poses[0], eye: v() })
        // There is none until the lens first leaves the cab.
        const { transition, sight } = rig as unknown as { transition: number; sight: Sight }
        const lens = camera.position
        if (transition > left) state.flights++
        left = transition
        if (rig.inCab) {
          state.cab++
          inCab = true
          blind = 0
          continue
        }
        // The flight over the ridge peaks near 65 m a second. Out of the cab the picture cuts.
        if (!inCab)
          assert.ok(lens.distanceTo(prior) < 4.5, `Lens jump of ${lens.distanceTo(prior)} m`)
        inCab = false
        prior.copy(lens)
        assert.ok(lens.y > field.at(lens.x, lens.z) + 1.5, 'the lens is out of the ground')
        state.level = Math.min(state.level, -camera.getWorldDirection(v()).y)
        const seen = poses.some((pose) => {
          const { length: size } = STOCK[pose.vehicle]
          for (let along = -size / 2; along <= size / 2; along += 1.5) {
            const mark = asV(pose.position)
              .addScaledVector(asV(pose.tangent), along)
              .addScaledVector(Y, 2.2)
            if (field.at(mark.x, mark.z) > mark.y) continue
            const spot = mark.clone().project(camera)
            const framed = Math.abs(spot.x) < 1 && Math.abs(spot.y) < 1 && spot.z < 1
            if (framed && !sight.hides(mark, lens)) return true
          }
          return false
        })
        blind = seen ? 0 : blind + 1 / 30
        state.longest = Math.max(state.longest, blind)
      }
    },
  }
  prior.copy(rig.camera.position)
  const pose = trainPoses(graph, train)[0]
  rig.update(0, field, graph, { train, pose, eye: v() })
  prior.copy(rig.camera.position)
  return state
}

for (const aspect of [540 / 960, 1.78])
  test(`Follow stays outside the Hemlock tunnel and shows the train at its mouths, ${aspect.toFixed(2)}`, () => {
    const ride = hemlock(-55, aspect)
    ride.run(60, () => ride.at() > ride.length + 40)
    assert.ok(ride.at() > ride.length + 40, 'the train gets through')
    assert.equal(ride.cab, 0, 'the lens stays outside')
    assert.equal(ride.flights, 1)
    assert.ok(ride.level < 0.3, `over the ridge it looks down at the grass, ${ride.level}`)
    assert.ok(ride.longest < 6, `no train in the picture for ${ride.longest} s`)
  })

test('a train that brakes to a stop anywhere in the Hemlock tunnel stays in sight, or Follow takes the cab', () => {
  for (let brake = 30; brake <= 126; brake += 8) {
    const ride = hemlock(-10)
    ride.run(60, () => ride.at() > brake)
    ride.train.brake = true
    ride.train.throttle = 0
    ride.run(25)
    assert.equal(ride.train.speed, 0)
    const where = `stopped at ${ride.at().toFixed(0)} m`
    assert.ok(ride.longest < 6, `${where}: an empty picture for ${ride.longest.toFixed(1)} s`)
    assert.ok(ride.flights <= 2, `${where}: ${ride.flights} flights`)
    // And on its way again.
    ride.train.brake = false
    ride.train.throttle = 0.5
    ride.run(60, () => ride.at() > ride.length + 40)
    assert.ok(ride.at() > ride.length + 40, `${where}: it gets through`)
    assert.ok(ride.longest < 7, `${where}, then off: empty for ${ride.longest.toFixed(1)} s`)
    assert.ok(ride.flights <= 3, `${where}, then off: ${ride.flights} flights`)
  }
})

test('Follow taken up on a train that stands in the Hemlock tunnel shows it or takes the cab', () => {
  for (let at = -5; at <= 135; at += 5) {
    const ride = hemlock(at)
    ride.train.speed = ride.train.throttle = 0
    ride.train.brake = true
    ride.run(8)
    assert.ok(ride.longest < 1, `at ${at} m: an empty picture for ${ride.longest.toFixed(1)} s`)
    assert.equal(ride.flights, 0)
  }
})

test('a train that backs out of the Hemlock tunnel, from either end, stays in sight', () => {
  for (const turn of [50, 75, 85, 95, 105, 115, 140]) {
    const ride = hemlock(-10)
    ride.run(60, () => ride.at() > turn)
    ride.train.brake = true
    ride.train.throttle = 0
    ride.run(20)
    ride.train.brake = false
    ride.train.direction = -1
    ride.train.throttle = 0.5
    ride.run(80, () => ride.at() < -40)
    assert.ok(ride.at() < -40, `from ${turn} m it backs out`)
    assert.ok(ride.longest < 7, `from ${turn} m: empty for ${ride.longest.toFixed(1)} s`)
    assert.ok(ride.flights <= 2, `from ${turn} m: ${ride.flights} flights`)
  }
})

test('a hand on the throttle in the Hemlock tunnel does not send the lens to and fro', () => {
  const ride = hemlock(74)
  let clock = 0
  ride.run(200, () => {
    // Mostly at a crawl, with a short run every three seconds.
    ride.train.speed = clock % 90 < 15 ? 9 : 1
    clock++
    return ride.at() > ride.length + 40
  })
  // Over, back once at the most, and over again.
  assert.ok(ride.flights <= 3, `${ride.flights} flights over the ridge`)
  assert.ok(ride.longest < 8, `an empty picture for ${ride.longest.toFixed(1)} s`)
})

test('Follow taken up on a train under way in the Hemlock tunnel never opens on an empty mouth', () => {
  for (let at = 0; at <= 140; at += 10) {
    const ride = hemlock(at)
    ride.run(1)
    assert.ok(ride.longest < 0.1, `at ${at} m: an empty picture for ${ride.longest.toFixed(1)} s`)
  }
})

test('a lineside post in or before a tunnel is kept until the engine has passed it', () => {
  const layout = laurelgap()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const train = structuredClone(layout.trains[0])
  train.throttle = 0.5
  const rig = new Cameras()
  rig.camera.aspect = 1.6
  rig.reset(field, true)
  rig.set('trackside', field, true)
  const prior = v()
  let under = 0,
    distance = 0
  for (let i = 0; i < 160 * 30; i++) {
    if (i) stepTrains(graph, [train], 1 / 30)
    const pose = trainPoses(graph, train)[0]
    rig.update(i ? 1 / 30 : 0, field, graph, { train, pose, eye: v() })
    const lens = rig.camera.position
    if (graph.span(train.cursor.track).track.structure === 'tunnel') {
      under++
      if (i && lens.distanceTo(prior) > 1)
        assert.ok(distance > 37, `cut at ${train.cursor.s} m with the engine ${distance} m off`)
    }
    prior.copy(lens)
    distance = lens.distanceTo(asV(pose.position))
  }
  assert.ok(under > 100, `only ${under} frames in a tunnel`)
})

test('the ledges round the engine are cut a little each frame, not all when first looked past', () => {
  let cut = 0
  // Like the quarry, it cuts a cell once and then has it.
  const have = new Set<string>()
  const crags = new Crags({
    blocks: (x, z) => {
      if (have.has(`${x},${z}`)) return []
      have.add(`${x},${z}`)
      cut++
      const until = performance.now() + 1
      while (performance.now() < until);
      return []
    },
  })
  const engine = { x: 0, y: 0, z: 0 }
  crags.warm(engine)
  assert.ok(cut >= 1 && cut <= 3, `${cut} cells in one frame`)
  for (let i = 0; i < 200; i++) crags.warm(engine)
  const all = cut
  crags.warm(engine)
  assert.equal(cut, all, 'a finished ring is not walked again')
})

/** The firs of a table as forest.ts draws them: foot, height and spread. */
const firsOf = (layout: Layout, field: Field) =>
  layout.pieces
    .filter(({ kind }) => kind === 'pine' || kind === 'larch')
    .map(({ x, z, seed, scale, lift }) => {
      const rng = random(seed)
      const h = (0.8 + rng() * 0.44) * scale
      return { x, y: field.at(x, z) + lift - 0.17, z, h, w: (0.77 + rng() * 0.51) * scale }
    })

/** A lap of the Wintertal Local, and what the lens does on it. */
function winterLap(view: 'follow' | 'macro', aspect: number, throttle: number) {
  const layout = wintertal()
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const firs = firsOf(layout, field)
  const train = structuredClone(layout.trains[0])
  train.throttle = throttle
  const rig = new Cameras()
  rig.camera.aspect = aspect
  rig.reset(field, true)
  rig.set(view, field, true)
  /** Whether the boughs of a fir cross the line, tried every half metre against its outline. */
  const masked = (from: Vector3, to: Vector3) => {
    const ray = to.clone().sub(from)
    const flat = Math.hypot(ray.x, ray.z)
    const steps = Math.ceil(flat * 2)
    const near = firs.filter(({ x, z, w }) => {
      const u = ((x - from.x) * ray.x + (z - from.z) * ray.z) / (flat * flat)
      const t = Math.min(1, Math.max(0, u))
      return Math.hypot(x - from.x - t * ray.x, z - from.z - t * ray.z) < 2.6 * w
    })
    return near.some(({ x, y, z, h, w }) =>
      Array.from({ length: steps }, (_, i) => i / steps).some((t) => {
        const up = ((from.y + t * ray.y - y) / (10.4 * h) - 0.17) / 0.83
        if (up > 1) return false
        const reach = 2.3 * w * (1 - Math.max(0, up)) ** 0.72
        return Math.hypot(from.x + t * ray.x - x, from.z + t * ray.z - z) < reach
      }),
    )
  }
  const frames: { track: string; s: number; way: number; tilt: number; off: number; lost: number }[] =
    []
  const from = train.cursor.s
  let away = false
  // All the way round, until it stands where it started.
  for (let i = 0; !(away && train.cursor.track === 'wintertal' && train.cursor.s >= from); i++) {
    assert.ok(i < 12000, 'the train does not come round')
    if (i) stepTrains(graph, [train], 1 / 30)
    away ||= train.cursor.track === 'black-fell'
    const pose = trainPoses(graph, train)[0]
    rig.update(i ? 1 / 30 : 0, field, graph, { train, pose, eye: v() })
    if (rig.inCab) continue
    const at = asV(pose.position).addScaledVector(Y, 1.85)
    const along = asV(pose.tangent)
    const arm = rig.camera.position.clone().sub(at)
    const flat = Math.hypot(arm.x, arm.z)
    const marks = [-6, 0, 6].map((d) => at.clone().addScaledVector(along, d))
    frames.push({
      ...train.cursor,
      way: Math.atan2(arm.x * along.x + arm.z * along.z, arm.z * along.x - arm.x * along.z),
      tilt: Math.atan2(arm.y, flat),
      off: arm.length(),
      lost: i % 5 ? 0 : marks.filter((mark) => masked(mark, rig.camera.position)).length / 3,
    })
  }
  return frames
}

/** How often a run of bearings turns back on itself by more than eight degrees. */
function returns(ways: number[]) {
  let turns = 0,
    way = 0,
    far = ways[0]
  for (const at of ways) {
    const by = Math.atan2(Math.sin(at - far), Math.cos(at - far))
    if (by * way < 0 && Math.abs(by) < 0.14) continue
    if (by * way < 0) turns++
    if (way || Math.abs(by) > 0.14) {
      way = Math.sign(by) || way
      far = at
    }
  }
  return turns
}

for (const [view, aspect] of [
  ['macro', 1.6],
  ['macro', 390 / 844],
  ['follow', 1.6],
  ['follow', 390 / 844],
] as const)
  for (const throttle of [5 / 16, 0.75])
    test(`round Wintertal in ${view} at ${aspect.toFixed(2)} and throttle ${throttle.toFixed(2)} the lens keeps its distance in the woods and swings once for the viaduct`, () => {
      const frames = winterLap(view, aspect, throttle)
      const seen = new Set(frames.map(({ track }) => track))
      for (const track of ['underpass', 'rim', 'upper-meadow', 'ridgeway', 'station-bend'])
        assert.ok(seen.has(track), `the lap leaves out ${track}`)
      const share = (test: (frame: (typeof frames)[number]) => boolean) =>
        frames.filter(test).length / frames.length
      const arm = view === 'macro' ? 21 : 38
      // The last of the cutting before the tunnel is rock on both sides.
      const steep = share(({ tilt }) => tilt > PI / 4)
      assert.ok(steep < 0.05, `${(steep * 100).toFixed(1)} % of the lap is from over the roof`)
      const close = share(({ off }) => off < arm / 2)
      assert.ok(close < 0.01, `${(close * 100).toFixed(1)} % of the lap is from too near`)
      // Out of the forest and into the station the lens stays low beside the train.
      const arrival = frames.filter(({ track, s }) => track === 'wintertal' && s < 40)
      assert.ok(arrival.length > 60, `only ${arrival.length} frames of the station`)
      const top = (Math.max(...arrival.map(({ tilt }) => tilt)) * 180) / PI
      assert.ok(top < 35, `the lens comes into the station ${top.toFixed(0)}° above the train`)
      // Every fifth frame looks past the firs.
      const lost = frames.reduce((sum, frame) => sum + frame.lost, 0) / (frames.length / 5)
      assert.ok(lost < 0.015, `the firs hide ${(lost * 100).toFixed(1)} % of the engine`)
      // Under the sky arches, from the mill race until the last wagon is through.
      const under = frames.filter(
        ({ track, s }) => (track === 'mill-race' && s > 45) || (track === 'underpass' && s < 75),
      )
      const turns = returns(under.map(({ way }) => way))
      assert.ok(turns <= 1, `the lens turns back ${turns} times at the piers`)
      const near = Math.min(...under.map(({ off }) => off))
      assert.ok(near > arm * 0.6, `the lens comes within ${near.toFixed(1)} m under the arches`)
    })

test('a lens looks past a fir over its tip or beside its boughs, but not through it', () => {
  const fir = { x: 20, y: 0, z: 0, h: 1, w: 1 }
  const cover = new Cover([], [], [fir])
  const mark = v(0, 2, 0)
  assert.ok(cover.wooded && cover.hides(mark, v(40, 6, 0)))
  assert.ok(!cover.hides(mark, v(40, 22, 0)), 'over the tip')
  assert.ok(!cover.hides(mark, v(40, 6, 8)), 'beside the boughs')
  assert.ok(!cover.hides(mark, v(16, 3, 0)), 'the fir stands beyond the lens')
  assert.ok(cover.hides(v(0, 8.5, 0), v(40, 8.5, 0)))
  assert.ok(!cover.hides(v(0, 8.5, 1.5), v(40, 8.5, 1.5)), 'a fir is narrow near its tip')
  assert.ok(cover.crowds(v(17, 4, 0)) && !cover.crowds(v(17, 14, 0)) && !cover.crowds(v(12, 4, 0)))
  assert.ok(!new Cover([], []).wooded)
  // The outline holds the boughs that forest.ts draws, but for the clear corners of their cards.
  for (const index of [0, 1, 2]) {
    const points = clusterGeometry(index, false).getAttribute('position')
    let out = 0
    for (let i = 0; i < points.count; i++) {
      if (Math.hypot(points.getX(i), points.getZ(i)) > spread(fir, points.getY(i))) out++
    }
    assert.ok(out / points.count < 0.25, `${out} of ${points.count} bough corners stand clear`)
  }
})
