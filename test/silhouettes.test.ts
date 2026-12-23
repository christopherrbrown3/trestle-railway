import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import test from 'node:test'
import {
  type BufferGeometry,
  DirectionalLight,
  Frustum,
  Matrix4,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  type Scene,
  Vector3,
  type WebGLRenderer,
} from 'three'
import { STOCK, type Vehicle } from '../src/rail/types.ts'
import { VehicleModel, warpZ } from '../src/stock/index.ts'
import { GEAR, PIVOTS, SHADOWS, Silhouette, Silhouettes } from '../src/view/silhouettes.ts'
import { stockFile } from './fixtures/glb.ts'

const built = (file: string) => existsSync(new URL(`../public/stock/${file}`, import.meta.url))
/** A car as the table loads it: its own file and, where there is one, the detail beside it. */
async function carOf(kind: Vehicle) {
  const car = new VehicleModel(kind, await stockFile(`${kind}.glb`))
  if (built(`${kind}-detail.glb`)) car.graft(await stockFile(`${kind}-detail.glb`))
  return car
}
/** Put a car on a curve somewhere on the table, its wheels and rods part way round. */
function place(car: VehicleModel, travel = 1.37) {
  car.setGauge('standard')
  const half = STOCK[car.kind].wheelbase / 2
  const on = (x: number) => ({
    position: { x: 81 + x * 0.8, y: 17.5 + x * 0.02, z: -44 + x * 0.6 },
    tangent: { x: 0.8, y: 0.02, z: 0.6 + x * 0.004 },
  })
  const trucks = (STOCK[car.kind].trucks ?? []).map(on)
  car.pose(on(half), on(-half), travel, trucks)
  car.root.updateMatrixWorld(true)
}
const sun = new DirectionalLight()
sun.position.set(120, 60, 50)
sun.shadow.camera.position.copy(sun.position)
sun.shadow.camera.lookAt(80, 17, -44)
sun.shadow.camera.updateMatrixWorld(true)
const view = sun.shadow.camera.matrixWorldInverse

const opens = (node: Object3D | null): boolean => !node || (node.visible && opens(node.parent))
/** Where the sun sees every corner of the meshes that cast a car's shadow today. */
function before(car: VehicleModel) {
  const corners: Vector3[] = []
  car.root.traverse((item) => {
    if (!(item instanceof Mesh) || !item.castShadow || !opens(item)) return
    const { index, attributes } = item.geometry as BufferGeometry
    const seen = new Matrix4().multiplyMatrices(view, item.matrixWorld)
    const count = index?.count ?? attributes.position.count
    for (let i = 0; i < count; i++) {
      const p = new Vector3().fromBufferAttribute(attributes.position, index ? index.getX(i) : i)
      if (item.material.name === 'Chassis') p.z = warpZ(p.z, car.warp)
      corners.push(p.applyMatrix4(seen))
    }
  })
  return corners
}
/** Where the silhouette's shader puts every corner, leaving out faces shrunk to a point. */
function after(shape: Silhouette) {
  const { car, geometry, rows } = shape
  // three.js passes the caster itself where its types say scene.
  const asked = [{} as WebGLRenderer, shape as unknown as Scene, new PerspectiveCamera()] as const
  ;(shape.onBeforeShadow as (...args: unknown[]) => void)(...asked, sun.shadow.camera)
  assert.ok(shape.modelViewMatrix.equals(new Matrix4()))
  const { index, attributes } = geometry
  const corners: Vector3[] = []
  for (let i = 0; i < (index?.count ?? 0); i++) {
    const vertex = index?.getX(i) ?? 0
    const p = new Vector3().fromBufferAttribute(attributes.position, vertex)
    let pivot = attributes.pivot.getX(vertex)
    if (pivot >= GEAR) {
      pivot -= GEAR
      p.z = warpZ(p.z, car.warp)
    }
    const m = rows.subarray(pivot * 12, pivot * 12 + 12)
    if (m.every((n) => n === 0)) continue
    const row = (r: number) => m[r] * p.x + m[r + 1] * p.y + m[r + 2] * p.z + m[r + 3]
    corners.push(new Vector3(row(0), row(4), row(8)))
  }
  return corners
}

for (const kind of (Object.keys(STOCK) as Vehicle[]).filter((kind) => built(`${kind}.glb`)))
  test(`${kind}: one mesh casts the shadow of every part, at every level`, async () => {
    const car = await carOf(kind)
    const shape = new Silhouette(car)
    // Another car of the kind lays out the shape before anything has placed its meshes.
    const early = new Silhouette(await carOf(kind))
    for (const level of car.levels()) {
      early.car.setLevel(level)
      early.follow()
      car.setLevel(level)
      place(car)
      const parts = before(car)
      assert.ok(parts.length > 3000)
      shape.follow()
      const whole = after(shape)
      assert.equal(whole.length, parts.length, level)
      let apart = 0
      for (const [i, corner] of whole.entries()) apart = Math.max(apart, corner.distanceTo(parts[i]))
      assert.ok(apart < 2e-4, `${level}: a corner moved ${apart} m`)
      assert.equal(before(car).length, 0, `${level}: nothing else casts it`)
    }
    shape.dispose()
    car.dispose()
  })

test('only the sun sees a silhouette, and it is culled with its whole car', async () => {
  const car = await carOf('northern')
  place(car)
  const middle = car.body.getWorldPosition(new Vector3()).applyMatrix4(view)
  let farthest = 0
  for (const corner of before(car)) farthest = Math.max(farthest, corner.distanceTo(middle))
  const shape = new Silhouette(car)
  shape.follow()
  assert.ok(shape.castShadow)
  assert.equal(shape.layers.test(new PerspectiveCamera().layers), false)
  sun.shadow.camera.layers.enable(SHADOWS)
  assert.ok(shape.layers.test(sun.shadow.camera.layers))
  const reach = STOCK.northern.length / 2 + 4
  assert.ok(farthest < reach, `a corner stands ${farthest} m out, past ${reach} m`)
  const box = sun.shadow.camera
  for (const [aside, seen] of [
    [0, true],
    [200, false],
  ] as const) {
    box.left = middle.x + aside - 5
    box.right = middle.x + aside + 5
    box.bottom = middle.y - 5
    box.top = middle.y + 5
    box.near = 1
    box.far = 400
    box.updateProjectionMatrix()
    const frustum = new Frustum().setFromProjectionMatrix(
      new Matrix4().multiplyMatrices(box.projectionMatrix, view),
    )
    assert.equal(shape.intersectsFrustum(frustum), seen, `${aside} m aside`)
  }
})

test('cars of a kind share one shape, and the model takes it along when it goes', async () => {
  const [a, b] = [await carOf('daycoach'), await carOf('daycoach')]
  a.setPassengers(0)
  b.setPassengers(1)
  const all = new Silhouettes([a, b])
  place(a)
  place(b, 4.2)
  const seated = [before(a).length, before(b).length]
  all.follow()
  const [first, second] = all.root.children as Silhouette[]
  assert.equal(first.geometry, second.geometry)
  // The seating group a coach hides casts nothing, though the shared shape holds both.
  assert.notEqual(seated[0], seated[1])
  assert.deepEqual([after(first).length, after(second).length], seated)
  let freed = 0
  first.geometry.addEventListener('dispose', () => freed++)
  all.dispose()
  assert.equal(all.root.parent, null)
  assert.equal(freed, 0, 'the next table may need it')
  const parts: Mesh[] = []
  a.root.traverse((item) => {
    if (item instanceof Mesh && item.visible) parts.push(item)
  })
  for (const part of parts) part.geometry.dispose()
  assert.equal(freed, 1)
})

test('a car has fewer pivots than a phone has room for', async () => {
  // WebGL2 promises 256 rows, and three.js takes some twenty of them.
  assert.ok(PIVOTS * 3 + 24 <= 256)
  const engine = await carOf('northern')
  const pivots = new Set<Object3D | null>()
  engine.root.traverse((item) => {
    if (item instanceof Mesh) pivots.add(item.parent)
  })
  assert.ok(pivots.size > 30 && pivots.size <= PIVOTS && PIVOTS <= GEAR)
})
