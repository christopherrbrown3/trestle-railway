import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import test from 'node:test'
import { Box3, type Group, Mesh, type Object3D, Texture, Vector3 } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { GAUGES, STOCK, type Vehicle } from '../src/rail/types.ts'
import { VehicleModel } from '../src/stock/index.ts'
import { RIG, truckRestX } from './fixtures/rig.ts'

// Every stock model with a file on disk, in the registry's order. The expansion's
// models join the wheel, bounds and rig checks as their GLBs land; an id without
// one is skipped until the Blender lane builds it.
const kinds = (Object.keys(STOCK) as Vehicle[]).filter((kind) =>
  existsSync(new URL(`../public/stock/${kind}.glb`, import.meta.url)),
)

// Exercise the shipped glTF and its hierarchy. The packed files carry meshopt
// geometry and KTX2 maps; only the mesh data is read here, so the loader's texture
// hook stands in for the decoders a browser provides.
async function readModel(kind: Vehicle, file = `${kind}.glb`) {
  const bytes = await readFile(new URL(`../public/stock/${file}`, import.meta.url))
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new Texture() }))
  const gltf = await loader.parseAsync(data, '')
  assert.ok(bytes.byteLength < 4 * 1024 * 1024)
  for (const image of gltf.parser.json.images) {
    assert.equal(image.uri, undefined, 'all maps must be embedded')
    if (image.mimeType === 'image/png') {
      const payload = await gltf.parser.getDependency('bufferView', image.bufferView)
      assert.deepEqual([...new Uint8Array(payload, 0, 4)], [137, 80, 78, 71])
    } else {
      assert.equal(image.mimeType, 'image/ktx2', `${kind} carries a map that is neither PNG nor KTX2`)
    }
  }
  return gltf.scene
}

const sources: Partial<Record<Vehicle, Group>> = {}
for (const kind of kinds) sources[kind] = await readModel(kind)

const details: Partial<Record<Vehicle, Group>> = {}
for (const kind of kinds)
  if (existsSync(new URL(`../public/stock/${kind}-detail.glb`, import.meta.url)))
    details[kind] = await readModel(kind, `${kind}-detail.glb`)

function source(kind: Vehicle) {
  const group = sources[kind]
  assert.ok(group, `${kind} has no model on disk`)
  return group
}

function node(root: Object3D, name: string) {
  const result = root.getObjectByName(name)
  assert.ok(result, name)
  return result
}

function mesh(root: Object3D, name: string) {
  const result = node(root, name)
  assert.ok(result instanceof Mesh)
  return result
}

function near(a: number, b: number, tolerance = 1e-5) {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} should be close to ${b}`)
}

function aligned(object: Object3D, tangent: Vector3) {
  const nose = new Vector3(1, 0, 0).applyQuaternion(object.quaternion)
  near(nose.distanceTo(tangent.clone().normalize()), 0)
  near(new Vector3(0, 0, 1).applyQuaternion(object.quaternion).y, 0)
}

// The fit figures of sections 2.3 and 3.1, per gauge: the half-width and the top of
// the stock, and the flange band inside the rail heads.
const FIT = {
  metre: { halfWidth: 2.2, top: 5, flange: [0.39, 0.43] },
  standard: { halfWidth: 1.72, top: 4.95, flange: [0.61, 0.65] },
} as const

// The wheelset hangs under its axle at whichever level the file carries. The Northern's
// plain middle-level truck wheels ride on their truck instead, so read the points within
// the wheel's reach there. Heights come back in the truck's or the body's frame.
function wheelPoints(root: Object3D, { name, under }: { name: string; under: string }) {
  const axle = node(root, name)
  const { x, y } = axle.position
  for (const [holder, part, dx, dy] of [
    [axle, name, 0, y],
    [node(root, under), under, x, 0],
  ] as const)
    for (const suffix of ['', '_Mid', '_Far']) {
      const wheel = holder.getObjectByName(`${part}_Chassis${suffix}`)
      if (!(wheel instanceof Mesh)) continue
      const at = wheel.geometry.getAttribute('position')
      return Array.from({ length: at.count }, (_, i) => i)
        .filter((i) => Math.abs(at.getX(i) - dx) < y + 0.04)
        .map((i) => ({ y: at.getY(i) + dy, z: at.getZ(i) }))
    }
  return assert.fail(`${name} carries no wheelset mesh`)
}

// One seating group shown, as the budgets count, section 2.7.3.
function trianglesAt(group: Group, seat: number) {
  const seats =
    group.getObjectByName('Body')?.children.filter((item) => item.name.startsWith('Passengers')) ?? []
  for (const seatNode of seats)
    seatNode.visible = seatNode.name === (seat % 2 === 0 ? 'PassengersA' : 'PassengersB')
  let triangles = 0
  group.traverseVisible((item) => {
    if (item instanceof Mesh) triangles += item.geometry.index.count / 3
  })
  for (const seatNode of seats) seatNode.visible = true
  return triangles
}

for (const kind of kinds) {
  test(`${kind} fits the track, wheelbase, clearance and geometry budget`, () => {
    const row = STOCK[kind]
    const fit = FIT[row.gauge]
    const bounds = new Box3().setFromObject(source(kind), true)
    near(bounds.min.x, -row.length / 2 - (row.offset ?? 0), 0.002)
    near(bounds.max.x, row.length / 2 - (row.offset ?? 0), 0.002)
    assert.ok(bounds.max.z < fit.halfWidth && bounds.min.z > -fit.halfWidth)
    if (kind === 'electric') near(bounds.max.y, 5)
    else if (row.gauge === 'metre') assert.ok(bounds.max.y < 5)
    else assert.ok(bounds.max.y <= fit.top)
    // The trucks stand at their rest positions, the body pivots at the wheelbase.
    RIG[kind].trucks.forEach((name, index) => {
      near(node(source(kind), name).position.x, truckRestX(kind, index))
    })
    // The wheelsets tread the rails at the vehicle's own gauge, section 2.3.
    // Every file is checked: the detail file's rolling wheels as well as the base file's.
    for (const [file, axle] of [source(kind), details[kind]].flatMap((group) =>
      group ? RIG[kind].axles.map((item) => [group, item] as const) : [],
    )) {
      const points = wheelPoints(file, axle)
      for (const side of [-1, 1]) {
        let runningSurface = Infinity
        let flange = Infinity
        for (const point of points) {
          const { y } = point
          const z = point.z * side
          if (Math.abs(z - GAUGES[row.gauge].gauge / 2) < 0.069)
            runningSurface = Math.min(y, runningSurface)
          if (z > fit.flange[0] && z < fit.flange[1]) flange = Math.min(y, flange)
        }
        near(runningSurface, 0, 0.011)
        assert.ok(flange < -0.01 && flange > -0.04)
      }
    }
    // The base file holds the middle and far levels, so its cap is their sum; the
    // Swiss files keep the caps they were built under.
    const budgets = RIG[kind].budgets
    const cap = budgets
      ? budgets.middle.triangles + budgets.far.triangles
      : kind === 'electric' || kind === 'diesel'
        ? 45000
        : 20000
    for (const index of [0, 1]) assert.ok(trianglesAt(source(kind), index) < cap)
  })

  // The steam rig rolls its drivers and rods in T7; VehicleModel poses the bogie rigs.
  if (RIG[kind].rig === 'bogie')
    test(`${kind} follows two graded tangents while wheels roll by signed distance`, () => {
      const model = new VehicleModel(kind, source(kind))
      const front = { position: new Vector3(7, 2.8, -2), tangent: new Vector3(0.8, 0.04, 0.6) }
      const rear = { position: new Vector3(1, 2.5, -5), tangent: new Vector3(1, 0.03, 0) }
      for (const travel of [-2.7, 0, 9.4]) {
        model.pose(front, rear, travel)
        near(model.body.position.distanceTo(new Vector3(4, 2.65, -3.5)), 0)
        aligned(model.body, front.position.clone().sub(rear.position))
        for (const [end, pivot] of [
          ['Front', front],
          ['Rear', rear],
        ] as const) {
          const truck = node(model.root, `${end}Bogie`)
          aligned(truck, pivot.tangent)
          near(truck.position.distanceTo(pivot.position), 0)
          for (const suffix of ['A', 'B']) {
            const axle = node(truck, `${end}Axle${suffix}`)
            near(axle.rotation.z * axle.position.y, -travel)
          }
        }
      }
      model.dispose()
    })
}

for (const [kind, color, eye] of [
  ['electric', 0xb72724, new Vector3(4.287, 2.726, 0.48)],
  ['diesel', 0x19466a, new Vector3(1.66, 2.972, 0.48)],
] as const) {
  test(`${kind} speedometer, headlamps and paint are isolated per locomotive instance`, () => {
    const first = new VehicleModel(kind, source(kind))
    const second = new VehicleModel(kind, source(kind))
    const needle = node(first.body, 'Speedometer_Instruments')
    const zero = needle.rotation.z
    first.setSpeed(-12.5)
    near(needle.rotation.z, 0)
    near(node(second.body, 'Speedometer_Instruments').rotation.z, zero)
    first.setSpeed(100)
    near(needle.rotation.z, -zero)
    const front = mesh(first.body, 'Body_FrontLights').material
    const rear = mesh(first.body, 'Body_RearLights').material
    first.setLights(true)
    assert.ok(front.emissiveIntensity > 0 && rear.emissiveIntensity === 0)
    first.setLights(true, -1)
    assert.ok(front.emissiveIntensity === 0 && rear.emissiveIntensity > 0)
    first.setLights(false)
    assert.equal(rear.emissiveIntensity, 0)
    const paint = mesh(first.body, 'Body_Enamel')
    const original = mesh(second.body, 'Body_Enamel')
    assert.equal(paint.geometry, original.geometry)
    first.setColor('#123456')
    assert.equal(paint.material.color.getHex(), 0x123456)
    assert.equal(original.material.color.getHex(), color)
    assert.equal(first.eye.parent, first.body)
    near(first.eye.position.distanceTo(eye), 0)
    first.dispose()
    second.dispose()
  })
}

test('coach lighting and seating vary independently, and release is idempotent', () => {
  let releases = 0
  const coach = new VehicleModel('coach', source('coach'), () => {
    releases++
  })
  const other = new VehicleModel('coach', source('coach'))
  coach.setPassengers(1)
  for (const label of ['PassengersA', 'PassengersB']) {
    assert.notEqual(node(coach.body, label).visible, node(other.body, label).visible)
  }
  coach.setInterior(1)
  coach.setLights(true, 1, true)
  const interior = mesh(coach.body, 'Body_Interior').material
  const rear = mesh(coach.body, 'Body_RearLights').material
  assert.ok(interior.emissiveMap && interior.emissiveIntensity > 0 && rear.emissiveIntensity > 0)
  coach.setLights(false)
  assert.equal(rear.emissiveIntensity, 0)
  assert.ok(interior.emissiveIntensity > 0)
  coach.setInterior(-1)
  assert.equal(interior.emissiveIntensity, 0)
  assert.ok(mesh(other.body, 'Body_Interior').material.emissiveIntensity > 0)
  coach.dispose()
  coach.dispose()
  assert.equal(releases, 1)
  other.dispose()
})

for (const kind of ['boxcar', 'flatbed'] as const) {
  test(`${kind} keeps wood finish when painted and shows rear markers only at the tail`, () => {
    const model = new VehicleModel(kind, source(kind))
    const timber = mesh(model.body, 'Body_Larch').material
    assert.ok(timber.map)
    const color = timber.color.clone()
    model.setColor('#845622')
    assert.equal(mesh(model.body, 'Body_Enamel').material.color.getHex(), 0x845622)
    assert.ok(timber.color.equals(color))
    const rear = mesh(model.body, 'Body_RearLights').material
    const front = mesh(model.body, 'Body_FrontLights').material
    model.setLights(true, 1, false)
    assert.equal(rear.emissiveIntensity, 0)
    model.setLights(true, 1, true)
    assert.equal(front.emissiveIntensity, 0)
    assert.ok(rear.emissiveIntensity > 0)
    model.setLights(false)
    assert.equal(rear.emissiveIntensity, 0)
    model.dispose()
  })
}

test('all freight models fit the additional download budget', async () => {
  let bytes = 0
  for (const kind of ['diesel', 'boxcar', 'flatbed']) {
    bytes += (await stat(new URL(`../public/stock/${kind}.glb`, import.meta.url))).size
  }
  assert.ok(bytes < 5.8 * 1024 * 1024)
})

test('flatbed carries a textured timber stack inside its loading gauge', () => {
  const flatbed = source('flatbed')
  for (const name of ['Body_Bark', 'Body_Heartwood']) {
    const load = mesh(flatbed, name)
    assert.ok(load.material.map)
    const bounds = new Box3().setFromObject(load, true)
    assert.ok(bounds.max.x < 4.9 && bounds.min.x > -4.9)
    assert.ok(bounds.max.y < 3 && bounds.min.y > 1.24)
    assert.ok(bounds.max.z < 1.15 && bounds.min.z > -1.15)
    const span = bounds.getSize(new Vector3())
    assert.ok(span.x >= 8.3 && span.y >= 1.5 && span.z >= 2)
  }
})

for (const kind of ['electric', 'diesel'] as const) {
  test(`${kind} cab controls move independently and cylinder pressure builds and releases gradually`, () => {
    const engine = new VehicleModel(kind, source(kind))
    const second = new VehicleModel(kind, source(kind))
    const control = { direction: 1 as const, brake: false, speed: 10, throttle: 0.65, lights: true }
    const pilot = (label: string, model = engine) =>
      mesh(model.body, `Pilot${label}_PilotLights`).material
    const gauge = node(engine.body, 'BrakeGauge_Instruments')
    const air = node(engine.body, 'AirGauge_Instruments')
    engine.setControls(control, 0)
    assert.ok(pilot('V').emissiveIntensity > 0 && pilot('LAMP').emissiveIntensity > 0)
    assert.equal(pilot('R').emissiveIntensity, 0)
    assert.equal(pilot('V', second).emissiveIntensity, 0)
    const off = gauge.rotation.z,
      fullAir = air.rotation.z
    const brake = { ...control, brake: true, lights: false }
    engine.setControls(brake, 0.15)
    const half = gauge.rotation.z
    engine.setControls(brake, 1)
    const on = gauge.rotation.z
    assert.ok(on < half && half < off && air.rotation.z > fullAir)
    assert.ok(pilot('P').emissiveIntensity > 0 && pilot('0').emissiveIntensity > 0)
    assert.equal(pilot('LAMP').emissiveIntensity, 0)
    assert.ok(node(engine.body, 'ToggleP_Alloy').rotation.x < 0)
    assert.ok(node(engine.body, 'ToggleL_Alloy').rotation.x > 0)
    engine.setControls({ ...control, direction: -1, speed: -2 }, 0.4)
    assert.ok(pilot('R').emissiveIntensity > 0 && gauge.rotation.z > on)
    assert.equal(pilot('V').emissiveIntensity, 0)
    assert.equal(pilot('P').emissiveIntensity, 0)
    assert.ok(node(engine.body, 'ToggleP_Alloy').rotation.x > 0)
    let count = 0
    pilot('R').addEventListener('dispose', () => count++)
    engine.dispose()
    engine.dispose()
    second.dispose()
    assert.equal(count, 1)
  })
}
test('only the outside ends carry lamps, reversing changes white head to red marker', () => {
  const loco = new VehicleModel('electric', source('electric'))
  const helper = new VehicleModel('diesel', source('diesel'))
  const wagon = new VehicleModel('boxcar', source('boxcar'))
  const nose = mesh(loco.body, 'Body_FrontLights').material
  const tail = mesh(wagon.body, 'Body_RearLights').material
  for (const dir of [1, -1] as const) {
    loco.setLights(true, dir, false, true)
    helper.setLights(true, dir, false, false)
    wagon.setLights(true, dir, true, false)
    assert.equal(mesh(helper.body, 'Body_FrontLights').material.emissiveIntensity, 0)
    assert.equal(mesh(helper.body, 'Body_RearLights').material.emissiveIntensity, 0)
    assert.equal(mesh(loco.body, 'Body_RearLights').material.emissiveIntensity, 0)
    assert.equal(mesh(wagon.body, 'Body_FrontLights').material.emissiveIntensity, 0)
    assert.ok(nose.emissiveIntensity > 0 && tail.emissiveIntensity > 0)
    assert.equal(nose.emissive.getHex(), dir === 1 ? 0xffdda0 : 0xff1809)
    assert.equal(tail.emissive.getHex(), dir === -1 ? 0xffdda0 : 0xff1809)
  }
  for (const car of [loco, helper, wagon]) car.dispose()
})
