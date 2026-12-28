import assert from 'node:assert/strict'
import test from 'node:test'
import { type Box3, type Group, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three'
import {
  type Cursor,
  type Network,
  type Point,
  RailGraph,
  STOCK,
  type Track,
  type Train,
  trainPoses,
} from '../src/rail/index.ts'
import type { Gauge } from '../src/rail/types.ts'
import { VehicleModel, warpZ } from '../src/stock/index.ts'
import { FULL_GEAR, joint, REVERSE_SECONDS } from '../src/stock/steam.ts'
import { stockFile } from './fixtures/glb.ts'
import { standin } from './fixtures/rig.ts'

// The steam rig of plan 2.4, posed by T7 against the built No. 917 at every level it ships:
// the base file's middle and far meshes and the detail file's full meshes, which repeat the
// same pivot tree. The rods and valve gear are solved from the main driver every frame.

const base = await stockFile('northern.glb')
const detail = await stockFile('northern-detail.glb')
const SIDES = ['R', 'L'] as const
const DRIVERS = ['Driver1', 'Driver2', 'Driver3', 'Driver4']
const RADIUS = 0.889
const CONTROLS = { direction: 1 as 1 | -1, speed: 0, throttle: 0.5, brake: false, lights: true }
/** Mid gear as built, then the reverser thrown each way with time for the yoke to follow. */
const GEARS: readonly [string, (model: VehicleModel) => void][] = [
  ['mid', () => {}],
  ['forward', (model) => model.setControls(CONTROLS, 60)],
  ['back', (model) => model.setControls({ ...CONTROLS, direction: -1 }, 60)],
]

function node(root: Object3D, name: string) {
  const result = root.getObjectByName(name)
  assert.ok(result, name)
  return result
}

/** A node's origin, or a point in its frame, in the body's frame. */
function inBody(model: VehicleModel, item: Object3D, point = new Vector3()) {
  model.root.updateMatrixWorld(true)
  return model.body.worldToLocal(item.localToWorld(point.clone()))
}

function within(a: Vector3, b: Vector3, tolerance: number, what: string) {
  const gap = a.distanceTo(b)
  assert.ok(gap <= tolerance, `${what}: ${(gap * 1000).toFixed(2)} mm apart`)
}

const pivot = (x: number, z = 0, heading = 0) => ({
  position: new Vector3(x, 0.4, z),
  tangent: new Vector3(Math.cos(heading), 0.01, Math.sin(heading)),
})

/** A body pose on a gentle curve and grade, so every check runs in the body's own frame. */
function poseAt(model: VehicleModel, travel: number) {
  model.pose(pivot(2.955, 0.1, 0.07), pivot(-2.955, -0.1, -0.07), travel)
}

/** The rest pose read straight from the file: lengths, guides and joints as built. */
function restOf(source: Group, side: 'R' | 'L') {
  const at = (name: string) => node(source, name).position.clone()
  return {
    axle: at('Driver2'),
    crank: at(`Crank${side}`),
    eccentric: at(`Eccentric${side}`),
    mainRod: at(`MainRod${side}End`).length(),
    crosshead: at(`Crosshead${side}`),
    lengths: Object.fromEntries(
      [
        'MainRod',
        'EccentricRod',
        'ExpansionLink',
        'SwingLink',
        'BellCrank',
        'RadiusRod',
        'CombinationLever',
        'UnionLink',
      ].map((part) => [part, at(`${part}${side}End`).length()]),
    ),
  }
}

const sources = [
  ['middle and far', base],
  ['full', detail],
] as const
const phases = Array.from({ length: 73 }, (_, i) => ((i - 36) / 36) * 2 * Math.PI * RADIUS)

for (const [label, source] of sources) {
  for (const gauge of ['standard', 'metre'] as Gauge[]) {
    test(`No. 917 (${label}) on ${gauge} gauge: drivers roll with travel and the side rods hold every crank pin`, () => {
      const model = new VehicleModel('northern', source)
      model.setGauge(gauge)
      for (const travel of phases) {
        poseAt(model, travel)
        for (const name of [
          ...DRIVERS,
          'PilotAxleA',
          'PilotAxleB',
          'TrailingAxleA',
          'TrailingAxleB',
        ]) {
          const axle = node(model.root, name)
          assert.ok(Math.abs(axle.rotation.z * axle.position.y + travel) < 1e-9, name)
        }
        const main = node(model.root, 'Driver2')
        for (const side of SIDES) {
          const crank = node(main, `Crank${side}`).position
          const rod = node(model.root, `SideRod${side}`)
          assert.ok(Math.abs(rod.rotation.z) < 1e-12, 'side rods never rotate')
          for (const name of DRIVERS) {
            const driver = node(model.root, name)
            const pin = inBody(model, driver, crank)
            const bearing = inBody(model, rod, new Vector3(driver.position.x - main.position.x, 0, 0))
            within(pin, bearing, 0.001, `${name} crank pin ${side} at ${travel.toFixed(2)} m`)
          }
        }
      }
      model.dispose()
    })

    test(`No. 917 (${label}) on ${gauge} gauge: main rods keep their length onto crossheads that slide on their guides`, () => {
      const model = new VehicleModel('northern', source)
      model.setGauge(gauge)
      for (const side of SIDES) {
        const rest = restOf(source, side)
        const span = { low: Infinity, high: -Infinity }
        for (const travel of phases) {
          poseAt(model, travel)
          const rod = node(model.root, `MainRod${side}`)
          const end = inBody(model, node(rod, `MainRod${side}End`))
          const start = inBody(model, rod)
          const crosshead = node(model.root, `Crosshead${side}`)
          const wrist = inBody(model, crosshead)
          assert.ok(Math.abs(end.distanceTo(start) - rest.mainRod) < 0.01, 'main rod length')
          within(end, wrist, 0.001, `main rod ${side} small end`)
          within(start, inBody(model, node(model.root, `Crank${side}`)), 0.001, 'big end')
          // On its guide: level with the slide bars, never turning, inside the stroke.
          assert.ok(Math.abs(wrist.y - rest.crosshead.y) < 0.001, 'crosshead height')
          assert.ok(Math.abs(wrist.z - warpZ(rest.crosshead.z, model.warp)) < 1e-9)
          assert.ok(Math.abs(crosshead.rotation.z) < 1e-12)
          // The guides lie level with the main axle, so the dead centres are L ± r ahead of it.
          assert.ok(Math.abs(rest.crosshead.y - rest.axle.y) < 1e-9)
          const throw_ = Math.hypot(rest.crank.x, rest.crank.y)
          assert.ok(wrist.x <= rest.axle.x + rest.mainRod + throw_ + 0.001)
          assert.ok(wrist.x >= rest.axle.x + rest.mainRod - throw_ - 0.001)
          span.low = Math.min(span.low, wrist.x)
          span.high = Math.max(span.high, wrist.x)
        }
        // The full stroke is twice the 16-inch crank throw.
        const stroke = 2 * Math.hypot(rest.crank.x, rest.crank.y)
        assert.ok(Math.abs(span.high - span.low - stroke) < 0.001, `${side} stroke`)
      }
      model.dispose()
    })

    test(`No. 917 (${label}) on ${gauge} gauge: the valve gear meets at every pin in every gear`, () => {
      const model = new VehicleModel('northern', source)
      model.setGauge(gauge)
      for (const [gear, throwTo] of GEARS) {
        throwTo(model)
        for (const side of SIDES) {
          const rest = restOf(source, side)
          const swing = { low: Infinity, high: -Infinity }
          for (const travel of phases) {
            poseAt(model, travel)
            const at = (name: string) => inBody(model, node(model.root, name))
            const flat = (name: string) => at(name).setZ(0)
            const pins: [string, Vector3, Vector3][] = [
              ['return crank', at(`EccentricRod${side}`), at(`Eccentric${side}`)],
              ['link foot', flat(`EccentricRod${side}End`), flat(`ExpansionLink${side}End`)],
              ['yoke hanger', flat(`SwingLink${side}`), flat('ReverseYokeHanger')],
              ['middle pin', at(`SwingLink${side}End`), at(`ExpansionLink${side}Die`)],
              ['bell crank', at(`ExpansionLink${side}`), at(`BellCrank${side}In`)],
              ['radius rod', flat(`RadiusRod${side}`), flat(`BellCrank${side}End`)],
              ['lever', at(`RadiusRod${side}End`), at(`CombinationLever${side}`)],
              ['valve stem', flat(`CombinationLever${side}Pin`), flat(`ValveStem${side}`)],
              ['union link', at(`CombinationLever${side}End`), at(`UnionLink${side}End`)],
              ['wrist', flat(`UnionLink${side}`), flat(`Crosshead${side}`)],
              ['reach rod', at('ReachRod'), at('ReverseYokeEnd')],
            ]
            for (const [what, a, b] of pins)
              within(a, b, 0.001, `${gear} ${side} ${what} at ${travel}`)
            // The links keep their lengths, and the frame's own pivots stay on the frame.
            for (const [part, length] of Object.entries(rest.lengths)) {
              const span = at(`${part}${side}End`).distanceTo(at(`${part}${side}`))
              assert.ok(Math.abs(span - length) < 0.001, `${side} ${part} length`)
            }
            for (const name of [`BellCrank${side}`, 'ReverseYoke'])
              within(flat(name), node(source, name).position.clone().setZ(0), 1e-9, name)
            // The valve stem slides level in its guide and the reach rod's far end keeps its height.
            const stem = node(source, `ValveStem${side}`).position
            assert.ok(Math.abs(at(`ValveStem${side}`).y - stem.y) < 1e-9)
            const link = node(model.root, `ExpansionLink${side}`).rotation.z
            swing.low = Math.min(swing.low, link)
            swing.high = Math.max(swing.high, link)
          }
          // The return crank really rocks the link, rather than holding it still.
          assert.ok(swing.high - swing.low > 0.2, `${side} link swings ${swing.high - swing.low}`)
        }
      }
      model.dispose()
    })
  }
}

/** One full turn of the valve stem on a side, sampled each degree of the drivers' forward roll. */
function valveTurn(model: VehicleModel, side: 'R' | 'L') {
  return Array.from({ length: 360 }, (_, i) => {
    poseAt(model, (i / 360) * 2 * Math.PI * RADIUS)
    return node(model.root, `ValveStem${side}`).position.x
  })
}

test('the reverser throws the yoke, and the valve gear stands differently in forward and back gear', () => {
  const model = new VehicleModel('northern', base)
  const stands = (direction: 1 | -1) => {
    model.setControls({ ...CONTROLS, direction }, 60)
    poseAt(model, 0.35)
    const at = (name: string) => inBody(model, node(model.root, name))
    return {
      yoke: node(model.root, 'ReverseYoke').rotation.z,
      hanger: at('ReverseYokeHanger'),
      reach: at('ReachRod'),
      bell: SIDES.map((side) => node(model.root, `BellCrank${side}`).rotation.z),
      stem: SIDES.map((side) => at(`ValveStem${side}`).x),
    }
  }
  const ahead = stands(1)
  const back = stands(-1)
  // Forward gear leans the yoke toward the cylinders, back gear toward the cab.
  assert.ok(Math.abs(ahead.yoke + FULL_GEAR) < 1e-9 && Math.abs(back.yoke - FULL_GEAR) < 1e-9)
  assert.ok(ahead.hanger.x - back.hanger.x > 0.3, 'the hanger pin moves')
  assert.ok(ahead.reach.x - back.reach.x > 0.5, 'the reach rod follows the yoke')
  for (const i of [0, 1]) {
    assert.ok(Math.abs(ahead.bell[i] - back.bell[i]) > 0.05, 'the bell crank stands elsewhere')
    assert.ok(Math.abs(ahead.stem[i] - back.stem[i]) > 0.02, 'the valve stands elsewhere')
  }
  model.dispose()
})

test('the full and middle levels draw every link between the yoke and the bell crank', () => {
  for (const [source, suffix] of [
    [detail, ''],
    [base, '_Mid'],
  ] as const)
    for (const side of SIDES)
      for (const part of ['SwingLink', 'ExpansionLink', 'BellCrank']) {
        const link = node(source, `${part}${side}_Alloy${suffix}`)
        assert.ok(link instanceof Mesh)
        link.geometry.computeBoundingBox()
        const { min, max } = link.geometry.boundingBox as Box3
        // The mesh reaches from the pin it turns on to the pin at its far end.
        for (const pin of [new Vector3(), node(source, `${part}${side}End`).position])
          for (const axis of ['x', 'y'] as const)
            assert.ok(
              min[axis] <= pin[axis] && pin[axis] <= max[axis],
              `${link.name} stops short of its pin`,
            )
      }
})

test('each gear opens the leading port: the valve moves with the way the engine runs', () => {
  const model = new VehicleModel('northern', base)
  const travels: number[] = []
  const leads: number[] = []
  for (const side of SIDES)
    for (const direction of [1, -1] as const) {
      model.setControls({ ...CONTROLS, direction }, 60)
      const turn = valveTurn(model, side)
      // The front dead centre: the right pin starts there and the left follows a quarter later.
      const front = side === 'R' ? 0 : 90
      const near = (degrees: number) => turn[(front + degrees * direction + 720) % 360]
      // Inside admission: at front dead centre the valve is still moving forward to open the
      // front port wider, whichever way the wheels turn.
      assert.ok(near(4) - near(-4) > 0.005, `${side} ${direction}: ${near(4) - near(-4)}`)
      travels.push(Math.max(...turn) - Math.min(...turn))
      leads.push(near(0))
    }
  // The class J's valves travel 8.5 in at full gear. Back gear gives less, as built here.
  assert.ok(travels[0] > 0.2 && travels[0] < 0.225, `forward travel ${travels[0]}`)
  assert.ok(travels[1] > 0.14 && travels[1] < 0.2, `back travel ${travels[1]}`)
  assert.ok(Math.abs(travels[2] - travels[0]) < 0.001 && Math.abs(travels[3] - travels[1]) < 0.001)
  // A Baker gear's lead hardly changes with the reverser.
  for (const lead of leads) assert.ok(Math.abs(lead - leads[0]) < 0.02, `lead ${lead - leads[0]}`)
  model.dispose()
})

test('the power reverse carries the yoke over in its own time, and a new engine is already in gear', () => {
  const model = new VehicleModel('northern', base)
  const yoke = () => node(model.root, 'ReverseYoke').rotation.z
  assert.equal(Math.abs(yoke()), 0, 'mid gear as built')
  model.setControls(CONTROLS, 0)
  assert.ok(Math.abs(yoke() + FULL_GEAR) < 1e-9, 'placed in forward gear, even while paused')
  const seen = [yoke()]
  for (let i = 0; i < 40; i++) {
    model.setControls({ ...CONTROLS, direction: -1 }, REVERSE_SECONDS / 32)
    seen.push(yoke())
  }
  for (let i = 1; i < seen.length; i++) {
    assert.ok(seen[i] >= seen[i - 1], 'never turns back')
    assert.ok(seen[i] - seen[i - 1] < FULL_GEAR / 10, 'never jumps')
  }
  assert.ok(Math.abs(seen[16]) < 1e-9, 'mid gear halfway')
  assert.ok(Math.abs(seen[40] - FULL_GEAR) < 1e-9)
  // A paused railway holds the yoke where it is.
  model.setControls(CONTROLS, 0)
  assert.equal(yoke(), seen[40])
  model.dispose()
})

test('the right-hand crank leads the left by a quarter turn, as built', () => {
  const model = new VehicleModel('northern', base)
  const front = (side: 'R' | 'L') => {
    let best = { x: -Infinity, travel: 0 }
    for (let i = 0; i < 720; i++) {
      const travel = (i / 720) * 2 * Math.PI * RADIUS
      poseAt(model, travel)
      const x = node(model.root, `Crosshead${side}`).position.x
      if (x > best.x) best = { x, travel }
    }
    return best.travel
  }
  const quarter = (Math.PI / 2) * RADIUS
  assert.ok(Math.abs(front('R') - 0) < 0.01)
  assert.ok(Math.abs(front('L') - front('R') - quarter) < 0.01)
  model.dispose()
})

test('the rest pose of the file is the solved pose at no travel', () => {
  const model = new VehicleModel('northern', base)
  model.pose(pivot(2.955), pivot(-2.955), 0)
  for (const side of SIDES)
    for (const part of [
      'SideRod',
      'MainRod',
      'Crosshead',
      'EccentricRod',
      'ExpansionLink',
      'SwingLink',
      'BellCrank',
      'RadiusRod',
      'CombinationLever',
      'ValveStem',
      'UnionLink',
    ]) {
      const posed = node(model.root, `${part}${side}`)
      const built = node(base, `${part}${side}`)
      within(posed.position, built.position, 0.001, `${part}${side}`)
      assert.ok(Math.abs(posed.rotation.z) < 0.002, `${part}${side} turns at rest`)
    }
  model.dispose()
})

test('two links meet on the side they were built on', () => {
  const a = { x: 0, y: 0 }
  const b = { x: 2, y: 0 }
  const up = joint(a, b, 1.5, 1.5, 1)
  const down = joint(a, b, 1.5, 1.5, -1)
  assert.ok(Math.abs(up.x - 1) < 1e-12 && Math.abs(up.y - Math.sqrt(1.25)) < 1e-12)
  assert.ok(Math.abs(down.y + Math.sqrt(1.25)) < 1e-12)
  // Pulled past their reach, they meet on the line rather than failing.
  const taut = joint(a, { x: 5, y: 0 }, 1, 1, 1)
  assert.ok(Number.isFinite(taut.x) && taut.y === 0)
})

test('the stand-in steam rig poses, its side rods following the crank pins', () => {
  // The stand-in's links stand at plausible rest places rather than a built linkage, so it
  // shows only that the rig's names suffice: every rod moves with its pin and stays finite.
  const model = new VehicleModel('northern', standin('northern'))
  const step = (travel: number) => {
    model.pose(pivot(2.955), pivot(-2.955), travel)
    return {
      pin: inBody(model, node(model.root, 'CrankR')),
      rod: inBody(model, node(model.root, 'SideRodR')),
    }
  }
  const a = step(0)
  const b = step(1.3)
  within(b.rod.clone().sub(a.rod), b.pin.clone().sub(a.pin), 1e-9, 'side rod follows its pin')
  model.root.traverse((item) => {
    for (const value of [...item.position.toArray(), item.rotation.z])
      assert.ok(Number.isFinite(value), item.name)
  })
  model.dispose()
})

// --- Poses on the track: offset and extra trucks in trainPoses -----------------------------

const point = (id: string, x: number, z = 0) => ({ id, x, y: 0, z })
const track = (id: string, a: string, b: string): Track => ({ id, a, b, structure: 'ground' })
const cursor = (id: string, s: number, dir: 1 | -1 = 1): Cursor => ({ track: id, s, dir })

function consist(at: Cursor, vehicles: Train['vehicles']): Train {
  return {
    id: 'steam',
    name: 'steam',
    lights: true,
    color: '#7a1f12',
    vehicles,
    cursor: at,
    speed: 0,
    throttle: 0,
    direction: 1,
    brake: false,
  }
}

/** A circle of quarter cubics, as the rail tests lay one. */
function circuit(r: number): Network {
  const k = (r * 4 * (Math.SQRT2 - 1)) / 3
  return {
    nodes: [point('a', r, 0), point('b', 0, r), point('c', -r, 0), point('d', 0, -r)],
    tracks: [
      { ...track('ab', 'a', 'b'), c1: { x: r, y: 0, z: k }, c2: { x: k, y: 0, z: r } },
      { ...track('cb', 'c', 'b'), c1: { x: -r, y: 0, z: k }, c2: { x: -k, y: 0, z: r } },
      { ...track('cd', 'c', 'd'), c1: { x: -r, y: 0, z: -k }, c2: { x: -k, y: 0, z: -r } },
      { ...track('da', 'd', 'a'), c1: { x: k, y: 0, z: -r }, c2: { x: r, y: 0, z: -k } },
    ],
    switches: {},
  }
}

const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y + a.z * b.z
const minus = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z })

test('trainPoses sets the Northern ahead by its offset and carries its pilot and trailing trucks', () => {
  const graph = new RailGraph({
    nodes: [point('a', 0), point('b', 300)],
    tracks: [track('line', 'a', 'b')],
    switches: {},
  })
  for (const dir of [1, -1] as const) {
    const poses = trainPoses(graph, consist(cursor('line', 150, dir), ['northern', 'northerntender']))
    const [engine, tender] = poses
    const { offset = 0, wheelbase, trucks = [] } = STOCK.northern
    const origin = 150 + dir * offset
    assert.ok(Math.abs(engine.position.x - origin) < 1e-9)
    assert.ok(Math.abs(engine.front.position.x - (origin + (dir * wheelbase) / 2)) < 1e-9)
    assert.ok(Math.abs(engine.rear.position.x - (origin - (dir * wheelbase) / 2)) < 1e-9)
    assert.equal(engine.trucks.length, 2)
    engine.trucks.forEach((truck, i) => {
      assert.ok(Math.abs(truck.position.x - (origin + dir * trucks[i])) < 1e-9)
      assert.ok(Math.abs(truck.tangent.x - dir) < 1e-12)
    })
    // The engine's couplers stay where its length says: the tender follows unchanged.
    const behind = 150 - dir * (STOCK.northern.length / 2 + STOCK.northerntender.length / 2)
    assert.ok(Math.abs(tender.position.x - behind) < 1e-9)
    assert.deepEqual(tender.trucks, [])
  }
})

test('the pilot and trailing trucks ride the rails of a 45 m curve beneath their pins', () => {
  const graph = new RailGraph(circuit(45))
  for (const [s, dir] of [
    [20, 1],
    [40, -1],
  ] as const) {
    const [engine] = trainPoses(graph, consist(cursor('ab', s, dir), ['northern', 'northerntender']))
    const { trucks = [] } = STOCK.northern
    const model = new VehicleModel('northern', base)
    model.pose(engine.front, engine.rear, 0, engine.trucks)
    model.root.updateMatrixWorld(true)
    engine.trucks.forEach((truck, i) => {
      const hit = graph.nearest(truck.position)
      assert.ok(hit && hit.distance < 0.001, `truck ${i} is ${hit?.distance} m off the rails`)
      assert.ok(Math.abs(Math.abs(dot(truck.tangent, hit.tangent)) - 1) < 1e-6, 'tangent')
      // The truck stands under its pin on the body centre line.
      const along = dot(minus(truck.position, engine.position), engine.tangent)
      assert.ok(Math.abs(along - trucks[i]) < 0.01, `truck ${i} at ${along} m`)
      // On the curve it swings out from under the frame, as a pilot truck does.
      const across = Math.hypot(
        ...Object.values(
          minus(minus(truck.position, engine.position), {
            x: engine.tangent.x * along,
            y: engine.tangent.y * along,
            z: engine.tangent.z * along,
          }),
        ),
      )
      assert.ok(across > 0.2, `truck ${i} swings ${across} m`)
      const name = trucks[i] > 0 ? 'PilotTruck' : 'TrailingTruck'
      const pivotNode = node(model.root, name)
      within(
        pivotNode.getWorldPosition(new Vector3()),
        new Vector3().copy(truck.position),
        1e-6,
        name,
      )
      const nose = new Vector3(1, 0, 0).applyQuaternion(pivotNode.quaternion)
      assert.ok(nose.distanceTo(new Vector3().copy(truck.tangent)) < 1e-6)
      // Its wheelsets stand on the rails' centre line to within the chord of the truck.
      for (const letter of ['A', 'B']) {
        const axle = node(pivotNode, `${name.replace('Truck', 'Axle')}${letter}`)
        const centre = axle.getWorldPosition(new Vector3())
        centre.y -= axle.position.y
        const rail = graph.nearest(centre)
        assert.ok(rail && rail.distance < 0.01, `${axle.name} ${rail?.distance} m off`)
      }
    })
    model.dispose()
  }
})

test('without truck samples the pilot and trailing trucks ride rigidly under the body', () => {
  const model = new VehicleModel('northern', base)
  model.pose(pivot(2.955, 0, 0), pivot(-2.955, 0, 0), 0)
  for (const [name, x] of [
    ['PilotTruck', 6.36],
    ['TrailingTruck', -5.95],
  ] as const) {
    within(inBody(model, node(model.root, name)), new Vector3(x, 0, 0), 1e-9, name)
  }
  model.dispose()
})

// --- Wheelsets, levels, lamps and the shared hopper model ----------------------------------

test('three-axle trucks roll every axle, A to C', async () => {
  for (const kind of ['northerntender', 'widecab'] as const) {
    const model = new VehicleModel(kind, await stockFile(`${kind}.glb`))
    model.pose(pivot(4), pivot(-4), 3.1)
    for (const end of ['Front', 'Rear'])
      for (const letter of ['A', 'B', 'C']) {
        const axle = node(model.root, `${end}Axle${letter}`)
        assert.ok(Math.abs(axle.rotation.z * axle.position.y + 3.1) < 1e-9, axle.name)
      }
    model.dispose()
  }
})

test('a two-file vehicle draws one level at a time and a single-level one draws its only level', async () => {
  const shown = (model: VehicleModel) => {
    const names: string[] = []
    model.root.traverse((item) => {
      if (item instanceof Mesh && item.visible) names.push(item.name)
    })
    return names
  }
  const model = new VehicleModel('northern', base)
  assert.deepEqual(model.levels(), ['middle', 'far'])
  assert.ok(shown(model).length > 0 && shown(model).every((name) => name.endsWith('_Mid')))
  model.setLevel('far')
  assert.ok(shown(model).every((name) => name.endsWith('_Far')))
  model.setLevel('full')
  assert.ok(
    shown(model).every((name) => name.endsWith('_Mid')),
    'falls back to the finest loaded',
  )
  model.dispose()
  const swiss = new VehicleModel('electric', await stockFile('electric.glb'))
  swiss.setLevel('far')
  assert.deepEqual(swiss.levels(), ['full'])
  assert.ok(shown(swiss).length > 20)
  swiss.dispose()
})

test('lamps are optional: the Northern lights its head, the tender backs up white in reverse', async () => {
  const engine = new VehicleModel('northern', base)
  const tender = new VehicleModel('northerntender', await stockFile('northerntender.glb'))
  const material = (model: VehicleModel, finish: string) => {
    let found: Mesh | undefined
    model.root.traverse((item) => {
      if (item instanceof Mesh && item.material.name === finish) found ??= item
    })
    assert.ok(found, finish)
    return found.material as MeshStandardMaterial
  }
  const head = material(engine, 'FrontLights')
  const backup = material(tender, 'RearLights')
  for (const direction of [1, -1] as const) {
    engine.setLights(true, direction, false, true)
    tender.setLights(true, direction, true, false)
    assert.ok(head.emissiveIntensity > 0)
    assert.equal(head.emissive.getHex() === 0xffdda0, direction === 1)
    assert.ok(backup.emissiveIntensity > 0)
    assert.equal(backup.emissive.getHex(), direction === -1 ? 0xffdda0 : 0xff1809)
  }
  engine.dispose()
  tender.dispose()
})

test('the empty hopper shares the hopper model and hides its load', async () => {
  const hopper = await stockFile('hopper.glb')
  const empty = new VehicleModel('emptyhopper', hopper)
  const loaded = new VehicleModel('hopper', hopper)
  assert.equal(node(empty.body, 'Load').visible, false)
  assert.equal(node(loaded.body, 'Load').visible, true)
  empty.dispose()
  loaded.dispose()
})

test('hoppers behind an engine are numbered 3001 to 3006 in turn', async () => {
  const hopper = await stockFile('hopper.glb')
  const numbers = Array.from({ length: 7 }, (_, i) => {
    const car = new VehicleModel('hopper', hopper)
    car.setPassengers(i + 1)
    // The number is a uniform of the livery, so all of them share one program.
    const steps = new Set<number>()
    car.body.traverse((o) => {
      if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return
      const shader = {
        uniforms: {} as Record<string, { value: number }>,
        vertexShader: '',
        fragmentShader: '',
      }
      o.material.onBeforeCompile(shader as never, undefined as never)
      if (shader.uniforms.serial) steps.add(shader.uniforms.serial.value)
    })
    car.dispose()
    return 3001 + Math.round((Math.max(...steps) * 512) / 55)
  })
  assert.deepEqual(numbers, [3001, 3002, 3003, 3004, 3005, 3006, 3001])
})
