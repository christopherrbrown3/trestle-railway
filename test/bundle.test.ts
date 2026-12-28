import assert from 'node:assert/strict'
import test from 'node:test'
import {
  type BufferAttribute,
  CompressedTexture,
  Group,
  InterleavedBufferAttribute,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  RGBA_ASTC_4x4_Format,
  ShaderLib,
  Vector3,
} from 'three'
import type { GLTF } from 'three/addons/loaders/GLTFLoader.js'
import type { Vehicle } from '../src/rail/types.ts'
import { Bundle, bundle, GEAR } from '../src/stock/bundle.ts'
import { MAX_PARTS } from '../src/stock/finish.ts'
import { LEVELS, type Level, VehicleModel, warpZ } from '../src/stock/index.ts'
import { shareMaps } from '../src/stock/loader.ts'
import { soft } from '../src/stock/soft.ts'
import { Silhouettes } from '../src/view/silhouettes.ts'
import { bundledFile, readStock, stockFile } from './fixtures/glb.ts'

// The American stock draws each finish of a car once, and its shadow once. The merged car must
// be the car the file describes: the same triangles, in the same places, at every moment.

const AMERICAN = [
  'northern',
  'northerntender',
  'daycoach',
  'observation',
  'widecab',
  'hopper',
] as const satisfies Vehicle[]

const meshes = (root: Object3D) => {
  const found: Mesh[] = []
  root.traverse((item) => {
    if (item instanceof Mesh && item.name !== 'AshpanPool') found.push(item)
  })
  return found
}
const bundlesOf = (car: VehicleModel) => meshes(car.root) as Bundle[]
const levelOf = (name: string): Level =>
  name.endsWith('_Mid') ? 'middle' : name.endsWith('_Far') ? 'far' : 'full'

/** Run a car round a curve on a grade, on another gauge, with its controls well over. */
function drive(car: VehicleModel, travel: number) {
  const way = (x: number, y: number, z: number) => ({
    position: new Vector3(x, y, z),
    tangent: new Vector3(1, 0.02 * z, 0.1 * z).normalize(),
  })
  car.root.position.set(3, 0, -2)
  car.setGauge('metre')
  car.setPassengers(1)
  car.setControls({ direction: -1, speed: 6, throttle: 0.7, brake: false, lights: true }, 0.4)
  car.pose(way(204, 21.1, 3), way(196, 20.9, 2.6), travel, [way(207, 21.2, 3.3), way(192, 20.8, 2.5)])
  car.setControls({ direction: -1, speed: 6, throttle: 0.7, brake: true, lights: true }, 0.4)
  car.root.updateMatrixWorld(true)
}

type Corner = { at: Vector3; normal: Vector3; rest: number[]; met?: Corner }
const extras = (mesh: Mesh, i: number) =>
  ['color', 'uv', 'uv1'].flatMap((name) => {
    const values = mesh.geometry.attributes[name]
    return values ? Array.from({ length: values.itemSize }, (_, c) => values.getComponent(i, c)) : []
  })

/** Every triangle corner of a mesh as its own pivot and the warp place it. */
function* placed(mesh: Mesh, car: VehicleModel): Generator<Corner> {
  const { index, attributes } = mesh.geometry
  const turn = mesh.getWorldQuaternion(new Quaternion())
  const gear = (mesh.material as MeshStandardMaterial).name === 'Chassis'
  const known: Corner[] = []
  for (const i of index?.array ?? []) {
    if (known[i]) {
      yield known[i]
      continue
    }
    const at = new Vector3().fromBufferAttribute(attributes.position, i)
    if (gear) at.z = warpZ(at.z, car.warp)
    const normal = new Vector3().fromBufferAttribute(attributes.normal, i).applyQuaternion(turn)
    known[i] = { at: mesh.localToWorld(at), normal, rest: extras(mesh, i) }
    yield known[i]
  }
}

/** Every triangle corner a bundle draws, as its vertex shader places it. */
function* shaded(mesh: Bundle, car: VehicleModel, range = mesh.geometry.drawRange) {
  const { index, attributes } = mesh.geometry
  const pose = mesh.customDepthMaterial?.userData.pose.value as Float32Array
  const turn = mesh.getWorldQuaternion(new Quaternion())
  assert.ok(index)
  const known: Corner[] = []
  for (let k = range.start; k < range.start + range.count; k++) {
    const i = index.getX(k)
    if (known[i]) {
      yield known[i]
      continue
    }
    const rig = attributes.rig.getX(i)
    const row = (rig % GEAR) * 8
    const spin = new Quaternion().fromArray(pose, row)
    const at = new Vector3().fromBufferAttribute(attributes.position, i)
    if (rig >= GEAR) at.z = warpZ(at.z, car.warp)
    at.y *= pose[row + 7]
    at.applyQuaternion(spin).add(new Vector3().fromArray(pose, row + 4))
    const normal = new Vector3().fromBufferAttribute(attributes.normal, i)
    normal.applyQuaternion(spin).applyQuaternion(turn)
    known[i] = { at: mesh.localToWorld(at), normal, rest: extras(mesh, i) }
    yield known[i]
  }
}

for (const kind of AMERICAN)
  test(`a bundled ${kind} places every vertex where the file's own pivots do`, async () => {
    const plain = new VehicleModel(kind, await stockFile(`${kind}.glb`))
    plain.graft(await stockFile(`${kind}-detail.glb`))
    const merged = new VehicleModel(kind, await bundledFile(`${kind}.glb`))
    merged.graft(await bundledFile(`${kind}-detail.glb`))
    assert.deepEqual(merged.levels(), [...LEVELS])
    for (const level of LEVELS) {
      for (const car of [plain, merged]) {
        car.setLevel(level)
        drive(car, 2.3)
      }
      const bundles = bundlesOf(merged).filter((mesh) => levelOf(mesh.name) === level)
      for (const item of bundles) {
        assert.ok(item instanceof Bundle, item.name)
        const [tag, finish] = item.name.split('_')
        const own = meshes(plain.root).filter((mesh) => {
          const pivot = mesh.parent?.name ?? ''
          const held = /^(Passengers|Load)/.test(pivot) ? pivot : 'Body'
          return mesh.name.split('_')[1] === finish && levelOf(mesh.name) === level && held === tag
        })
        assert.ok(own.length > 0, item.name)
        const drawn = shaded(item, merged)
        let far = 0
        let bent = 0
        let other = 0
        for (const mesh of own)
          for (const want of placed(mesh, plain)) {
            const got = drawn.next().value as Corner
            if (want.met === got) continue
            want.met = got
            far = Math.max(far, got.at.distanceTo(want.at))
            bent = Math.max(bent, got.normal.distanceTo(want.normal))
            for (const [c, value] of want.rest.entries()) if (got.rest[c] !== value) other++
            if (got.rest.length !== want.rest.length) other++
          }
        assert.ok(drawn.next().done, `${item.name} draws more than the file has`)
        assert.ok(far < 1e-4, `${item.name} is ${far} m out of place`)
        assert.ok(bent < 1e-5, `${item.name} is lit from ${bent} aside`)
        assert.equal(other, 0, `${item.name} is painted or mapped otherwise`)
        // Culling keeps everything it draws, on the curve and on the other gauge.
        const sphere = item.geometry.boundingSphere?.clone().applyMatrix4(item.matrixWorld)
        for (const { at } of shaded(item, merged)) assert.ok(sphere?.containsPoint(at), item.name)
      }
      const total = (car: VehicleModel) => car.cost(level).triangles
      assert.equal(total(merged), total(plain))
    }
    plain.dispose()
    merged.dispose()
  })

test('a car draws each finish once, from one set of buffers a level', async () => {
  // Draws of the full, middle and far levels, one seating group at a time: 53, 42 and 16 for
  // the Northern before.
  const most: Record<(typeof AMERICAN)[number], [number, number, number]> = {
    northern: [11, 10, 5],
    northerntender: [6, 6, 5],
    daycoach: [9, 9, 4],
    observation: [10, 10, 5],
    widecab: [11, 11, 6],
    hopper: [3, 3, 3],
  }
  for (const kind of AMERICAN) {
    const car = new VehicleModel(kind, await bundledFile(`${kind}.glb`))
    car.graft(await bundledFile(`${kind}-detail.glb`))
    for (const [i, level] of LEVELS.entries()) {
      assert.ok(car.cost(level).calls <= most[kind][i], `${kind} ${level} ${car.cost(level).calls}`)
      const buffers = new Set<unknown>()
      for (const { name, geometry } of bundlesOf(car)) {
        if (levelOf(name) !== level) continue
        buffers.add(geometry.index)
        for (const item of Object.values(geometry.attributes))
          buffers.add(item instanceof InterleavedBufferAttribute ? item.data : item)
      }
      assert.ok(buffers.size <= 6, `${kind} ${level} holds ${buffers.size} buffers`)
    }
    for (const { details } of bundlesOf(car)) assert.ok(details.parts.length <= MAX_PARTS)
    car.dispose()
  }
})

test('one draw casts the shadow of everything a car shows, and nothing it hides', async () => {
  for (const kind of [...AMERICAN, 'emptyhopper'] as Vehicle[]) {
    const model = kind === 'emptyhopper' ? 'hopper' : kind
    const car = new VehicleModel(kind, await bundledFile(`${model}.glb`))
    car.graft(await bundledFile(`${model}-detail.glb`))
    for (const seats of [0, 1])
      for (const level of LEVELS) {
        car.setPassengers(seats)
        car.setLevel(level)
        const shown = bundlesOf(car).filter((mesh) => mesh.visible && mesh.parent?.visible)
        const casters = shown.filter((mesh) => mesh.castShadow)
        assert.equal(casters.length, 1, `${kind} ${level}`)
        const [caster] = casters
        const { start, count } = caster.geometry.drawRange
        caster.onBeforeShadow()
        const cast = { ...caster.geometry.drawRange }
        caster.onAfterShadow()
        assert.deepEqual(caster.geometry.drawRange, { start, count })
        const solid = shown.filter((mesh) => !mesh.material.name.endsWith('Glass'))
        const ranges = solid.map((mesh) => mesh.geometry.drawRange)
        assert.equal(
          cast.count,
          ranges.reduce((sum, range) => sum + range.count, 0),
          `${kind} ${level} with seats ${seats}`,
        )
        for (const range of ranges)
          assert.ok(range.start >= cast.start && range.start + range.count <= cast.start + cast.count)
      }
    car.dispose()
  }
})

test('the Appalachian shadow pass leaves packed cars on their own rigged caster', async () => {
  const packed = new VehicleModel('hopper', await bundledFile('hopper.glb'))
  const legacy = new VehicleModel('coach', await stockFile('coach.glb'))
  const silhouettes = new Silhouettes([packed, legacy])
  silhouettes.follow()
  assert.deepEqual(
    silhouettes.root.children.map(({ name }) => name),
    ['Shadow of coach'],
  )
  const casters = packed.body.children.filter(
    (item) => item instanceof Bundle && item.visible && item.castShadow,
  )
  assert.equal(casters.length, 1)
  assert.ok(casters[0] instanceof Bundle && casters[0].customDepthMaterial)
  silhouettes.dispose()
  packed.dispose()
  legacy.dispose()
})

test('dirt and lettering lie on a hopper and never take its colour', async () => {
  const source = await bundledFile('hopper.glb')
  const car = new VehicleModel('hopper', source)
  car.setColor('#1d1e20')
  for (const suffix of ['_Mid', '_Far']) {
    const body = bundlesOf(car).find((mesh) => mesh.name === `Body_Enamel${suffix}`)
    assert.ok(body, suffix)
    const { material, geometry } = body
    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: ShaderLib.standard.vertexShader,
      fragmentShader: ShaderLib.standard.fragmentShader,
    }
    material.onBeforeCompile(shader as never, undefined as never)
    // The sheet says how much livery shows where there is one, and the vertices where not.
    assert.equal(shader.uniforms.worn.value, suffix === '_Mid' ? 2 : 1)
    assert.match(shader.fragmentShader, /if\(worn>0\.\)diffuseColor\.rgb=/)
    // White lettering, brackets and grab irons show no livery. The sheets and ribs do.
    const { color } = geometry.attributes
    const { start, count } = geometry.drawRange
    let bare = 0
    let painted = 0
    for (let i = start; i < start + count; i++) {
      const vertex = geometry.index?.getX(i) ?? 0
      if (color.getW(vertex) === 0) bare++
      else painted++
    }
    assert.ok(bare > count * 0.1 && painted > count * 0.05, `${suffix}: ${bare} and ${painted}`)
  }
  // Every other car still multiplies its paint as before.
  const engine = new VehicleModel('widecab', await bundledFile('widecab.glb'))
  for (const mesh of bundlesOf(engine)) {
    const shader = {
      uniforms: {} as Record<string, { value: number }>,
      vertexShader: '',
      fragmentShader: '',
    }
    mesh.material.onBeforeCompile(shader as never, undefined as never)
    assert.equal(shader.uniforms.worn?.value ?? 0, 0, mesh.name)
  }
  car.dispose()
  engine.dispose()
})

test('two cars of one model share their geometry and pose their parts apart', async () => {
  const source = await bundledFile('northern.glb')
  const [a, b] = [0, 1].map(() => new VehicleModel('northern', source))
  drive(a, 1.1)
  drive(b, 2.2)
  const [mine, theirs] = [bundlesOf(a), bundlesOf(b)]
  for (const [i, mesh] of mine.entries()) {
    assert.equal(mesh.geometry, theirs[i].geometry)
    assert.notEqual(mesh.material, theirs[i].material)
  }
  const pose = (mesh: Bundle) => mesh.customDepthMaterial?.userData.pose.value as Float32Array
  assert.notDeepEqual(pose(mine[0]), pose(theirs[0]))
  a.dispose()
  b.dispose()
})

test('a file that was never packed, or moves too many parts, is refused', async () => {
  const loose = await readStock('hopper.glb')
  const mesh = meshes(loose)[0]
  mesh.geometry.setAttribute('normal', mesh.geometry.attributes.position as BufferAttribute)
  assert.throws(() => bundle(loose), /not packed stock/)
  assert.throws(() => bundle(new Group()), /Missing stock pivot Body/)
})

test('the soft spots are views of one sheet', () => {
  const [halo, pool, ember] = [soft('halo'), soft('pool'), soft('ember')]
  assert.equal(soft('halo'), halo)
  assert.ok(halo.source === pool.source && pool.source === ember.source)
  const { data, width } = halo.image as { data: Uint8Array; width: number }
  const alpha = (map: typeof halo, u: number, v: number) => {
    const x = Math.floor((map.offset.x + u * map.repeat.x) * width)
    const y = Math.floor(v * map.repeat.y * 64)
    return data[4 * (y * width + x) + 3]
  }
  for (const map of [halo, pool, ember]) {
    assert.ok(alpha(map, 0.5, 0.5) > 220)
    for (const edge of [0.001, 0.999]) assert.equal(alpha(map, edge, 0.5), 0)
  }
  // A finish with no map reads its colour from the halo, so that stays white throughout. The
  // flare of a trackside lamp fades in its colour, and meets no white at its edge.
  const flare = soft('flare')
  assert.equal(flare.source, halo.source)
  const left = flare.offset.x * width
  for (let i = 0; i < data.length; i += 4) {
    const x = (i / 4) % width
    if (x < 160) assert.deepEqual([...data.subarray(i, i + 3)], [255, 255, 255])
    if (x >= left - 1) assert.equal(data[i + 3], 255)
    if (x === left - 1 || x === left || x === width - 1) assert.ok(data[i] < 5)
  }
  assert.ok(data[4 * (width * 32 + left + 32)] > 230)
})

test('missing parser associations are skipped while stock maps still share', () => {
  /** A one-map file as the loader hands it over, with the map's bytes at the end. */
  const file = (name: string, bytes: number[]) => {
    const json = { images: [{ name, bufferView: 0 }], textures: [{ source: 0 }] }
    const data = new ArrayBuffer(28 + bytes.length)
    new Uint8Array(data).set(bytes, 28)
    const map = new CompressedTexture([], 4, 4, RGBA_ASTC_4x4_Format)
    const lit = map.clone()
    lit.channel = 1
    const scene = new Group()
    scene.add(new Mesh(undefined, new MeshStandardMaterial({ map, emissiveMap: lit })))
    const bufferViews = [{ byteLength: bytes.length }]
    // GLTFLoader also records scene objects without an association. A scenery kit has these
    // entries but no textures; stock's valid association must still reach the sharing path.
    const parser = {
      json: { ...json, bufferViews },
      associations: new Map<unknown, { textures?: number } | undefined>([
        [new Group(), undefined],
        [map, { textures: 0 }],
      ]),
    }
    shareMaps(data, { scene, parser } as unknown as GLTF)
    return { map, lit }
  }
  const first = file('Tinplate', [1, 2, 3, 4])
  const again = file('Tinplate', [1, 2, 3, 4])
  const other = file('Tinplate', [1, 2, 3, 5])
  const named = file('Relief', [1, 2, 3, 4])
  assert.equal(again.map.source, first.map.source)
  assert.equal(again.lit.source, first.map.source)
  assert.equal(again.lit.channel, 1)
  assert.notEqual(again.map, first.map)
  assert.notEqual(other.map.source, first.map.source)
  assert.notEqual(named.map.source, first.map.source)
})
