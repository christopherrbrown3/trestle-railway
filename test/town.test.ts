import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { type TestContext, test } from 'node:test'
import {
  Box3,
  type Group,
  type InstancedMesh,
  LOD,
  Mesh,
  type MeshStandardMaterial,
  PerspectiveCamera,
  ShaderLib,
  Texture,
  Vector3,
} from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PIECE_COST } from '../src/library/layout.ts'
import { GAUGES } from '../src/rail/index.ts'
import { Lamplight } from '../src/view/lamplight.ts'
import { assembleTown, type TownKind, town, townFinish } from '../src/village/appalachian/town.ts'
import { createVillage, villageFootprints } from '../src/village/index.ts'

const url = (name: string) => new URL(`../public/village/${name}.glb`, import.meta.url)
const levels = { Full: '', Mid: '_Mid', Far: '_Far' } as const
type Level = keyof typeof levels
/** Triangles a building may draw at each level. */
const budget: Record<TownKind, Record<Level, number>> = {
  depot: { Full: 130_000, Mid: 28_000, Far: 9_000 },
  camphouse: { Full: 42_000, Mid: 7_600, Far: 2_300 },
  store: { Full: 62_000, Mid: 12_500, Far: 3_900 },
  chapel: { Full: 60_000, Mid: 11_500, Far: 3_500 },
  bench: { Full: 1_500, Mid: 400, Far: 150 },
}
const near = (a: number, b: number, epsilon = 0.002) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} should be within ${epsilon} of ${b}`)

/** Read a packed file as the game does, with one map in place of the WebP sheet. */
async function open(name: string) {
  const bytes = readFileSync(url(name))
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'EXT_texture_webp', loadTexture: async () => new Texture() }))
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  return scene
}
const whole = async (name: string) => assembleTown(await open(name))

function mesh(scene: Group, pivot: string, level: Level) {
  const found = scene.getObjectByName(`${pivot}_Satin${levels[level]}`)
  assert.ok(found instanceof Mesh, `${pivot} ${level}`)
  return found as Mesh<Mesh['geometry'], MeshStandardMaterial>
}
const triangles = (m: Mesh) => (m.geometry.index?.count ?? 0) / 3

test('the pair of files holds one sheet, one material and every part of a building once', async () => {
  const base = readFileSync(url('town'))
  const json = JSON.parse(base.toString('utf8', 20, 20 + base.readUInt32LE(12)))
  assert.deepEqual([...json.extensionsRequired].sort(), [
    'EXT_texture_webp',
    'KHR_mesh_quantization',
    'KHR_meshopt_compression',
  ])
  assert.equal(json.materials.length, 1)
  assert.equal(json.images.length, 3)
  const detail = readFileSync(url('town-detail'))
  const fine = JSON.parse(detail.toString('utf8', 20, 20 + detail.readUInt32LE(12)))
  assert.equal(fine.images, undefined, 'the close detail wears the sheet of the base file')
  assert.ok(statSync(url('town')).size + statSync(url('town-detail')).size < 2.6 * 1024 * 1024)
  // Every place names a part that the building holds, and a part is held once however often it
  // stands.
  let copies = 0
  let kept = 0
  const scene = await open('town')
  scene.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const spans: [string, number, number, number, number][] = JSON.parse(o.userData.parts)
    const names = new Set(spans.map(([name]) => name))
    assert.equal(names.size, spans.length)
    const last = spans[spans.length - 1]
    assert.equal(last[1] + last[2], o.geometry.getAttribute('position').count)
    assert.equal(last[3] + last[4], o.geometry.index?.count)
    for (const places of Object.values<[string][]>(JSON.parse(o.userData.places))) {
      for (const [name] of places) assert.ok(names.has(name), `${o.name} ${name}`)
      copies += places.length
    }
    kept += spans.length
  })
  assert.ok(copies > kept * 2)
})

test('a building is one mesh at each level, inside its footprint and its budget', async () => {
  const [base, detail] = await Promise.all([whole('town'), whole('town-detail')])
  for (const [kind, limits] of Object.entries(budget) as [TownKind, Record<Level, number>][]) {
    const { width, depth, height } = villageFootprints[kind]
    const { pivot } = town.models[kind] ?? {}
    for (const name of typeof pivot === 'string' ? [pivot] : (pivot ?? [])) {
      let last = Number.POSITIVE_INFINITY
      for (const level of ['Full', 'Mid', 'Far'] as const) {
        const m = mesh(level === 'Full' ? detail : base, name, level)
        const count = triangles(m)
        assert.ok(count <= limits[level], `${name} ${level} has ${count} triangles`)
        assert.ok(count < last / 2, `${name} ${level} is not much lighter than the level above`)
        last = count
        const box = new Box3().setFromObject(m)
        assert.ok(box.max.x <= width / 2 + 0.002 && box.min.x >= -width / 2 - 0.002, `${level} width`)
        assert.ok(box.max.z <= depth / 2 + 0.002 && box.min.z >= -depth / 2 - 0.002, `${level} depth`)
        assert.ok(box.max.y <= height, `${level} height ${box.max.y}`)
        const { position, normal, color, uv } = m.geometry.attributes
        for (const attribute of [normal, color, uv]) assert.equal(attribute.count, position.count)
      }
    }
  }
})

test('a house without its yard keeps its walls, porch and lamps, and reaches no further', async () => {
  const { walls } = villageFootprints.camphouse
  const [base, detail] = await Promise.all([whole('town'), whole('town-detail')])
  const width = (m: Mesh) => {
    // Only the corners it draws: a bare house shares its points with the whole one.
    const { index } = m.geometry
    const p = m.geometry.getAttribute('position')
    assert.ok(index)
    let reach = 0
    for (let i = 0; i < index.count; i++) reach = Math.max(reach, Math.abs(p.getX(index.getX(i))))
    return 2 * reach
  }
  for (const name of ['HouseA', 'HouseB', 'HouseC'])
    for (const level of ['Full', 'Mid', 'Far'] as const) {
      const scene = level === 'Full' ? detail : base
      const [house, bare] = [mesh(scene, name, level), mesh(scene, `${name}Bare`, level)]
      assert.ok(width(house) > walls + 1, `${name} ${level} has a yard`)
      assert.ok(width(bare) <= walls + 0.002, `${name} ${level} is ${width(bare)} m wide`)
      assert.ok(triangles(bare) > triangles(house) * 0.5)
      assert.deepEqual(bare.userData.lights, house.userData.lights)
      assert.equal(bare.geometry.getAttribute('position'), house.geometry.getAttribute('position'))
    }
  const at = { kind: 'camphouse' as const, x: 0, y: 0, z: 0 }
  const [own, bare] = [at, { ...at, bare: true as const }].map((p) => town.variant?.(p, [p]))
  assert.equal(bare, (own ?? 0) + 3)
})

test('every company house has a fence, and the yards hold a privy, washing and stove wood', async () => {
  for (const file of ['town', 'town-detail']) {
    const scene = await open(file)
    const yards: string[][] = []
    scene.traverse((o) => {
      if (!(o instanceof Mesh) || !o.name.startsWith('House_Parts')) return
      for (const places of Object.values<[string][]>(JSON.parse(o.userData.places)))
        yards.push(places.map(([name]) => name))
    })
    assert.equal(yards.length, file === 'town' ? 6 : 3)
    for (const yard of yards) assert.ok(yard.includes('rails'))
    for (const thing of ['privy', 'wash', 'kindling'])
      assert.ok(yards.filter((yard) => yard.includes(thing)).length >= yards.length / 2, thing)
  }
})

test('the depot fills its platform and keeps its canopy clear of a passing train', async () => {
  const [base, detail] = await Promise.all([whole('town'), whole('town-detail')])
  const { width, depth } = villageFootprints.depot
  const clear = depth / 2 + GAUGES.standard.platform - GAUGES.standard.clear
  for (const level of ['Full', 'Mid', 'Far'] as const) {
    const m = mesh(level === 'Full' ? detail : base, 'Depot', level)
    const box = new Box3().setFromObject(m)
    near(box.max.x - box.min.x, width, 0.02)
    near(box.max.z, depth / 2, 0.01)
    assert.ok(box.min.y < -0.91, 'its foot goes into the ground')
    const p = m.geometry.getAttribute('position')
    for (let i = 0; i < p.count; i++)
      if (p.getY(i) > 0.02 && p.getY(i) < 5.2) assert.ok(p.getZ(i) <= clear, `${level} ${p.getZ(i)}`)
  }
})

test('no opening of the depot shows the sky through its wall', async () => {
  // Look at the front from many places along the platform. Whatever a ray meets first must face
  // the eye, or the player would see through the back of it.
  const m = mesh(await whole('town-detail'), 'Depot', 'Full')
  const p = m.geometry.getAttribute('position')
  const index = m.geometry.index
  assert.ok(index)
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()]
  const tall: { a: Vector3; b: Vector3; c: Vector3; box: Box3 }[] = []
  for (let i = 0; i < index.count; i += 3) {
    a.fromBufferAttribute(p, index.getX(i))
    b.fromBufferAttribute(p, index.getX(i + 1))
    c.fromBufferAttribute(p, index.getX(i + 2))
    const box = new Box3().setFromPoints([a, b, c])
    if (box.max.z < 3 || box.min.z > 5.3 || box.min.x > 6 || box.max.x < -6) continue
    tall.push({ a: a.clone(), b: b.clone(), c: c.clone(), box })
  }
  const n = new Vector3()
  const hit = new Vector3()
  const eye = new Vector3()
  const way = new Vector3()
  let looks = 0
  const gaps: string[] = []
  for (let x = -5; x <= 5; x += 0.313)
    for (let y = 0.3; y < 2.75; y += 0.271)
      for (const slant of [-0.9, 0, 0.9]) {
        eye.set(x + slant * 1.7, y, 5.3)
        way.set(-slant, 0, -1).normalize()
        let first = Number.POSITIVE_INFINITY
        let front = false
        for (const t of tall) {
          if (t.box.min.y > y || t.box.max.y < y) continue
          n.subVectors(t.b, t.a).cross(hit.subVectors(t.c, t.a))
          const turn = n.dot(way)
          if (Math.abs(turn) < 1e-9) continue
          const far = n.dot(hit.subVectors(t.a, eye)) / turn
          if (far < 0 || far >= first) continue
          hit.copy(eye).addScaledVector(way, far)
          const inside = [
            [t.a, t.b],
            [t.b, t.c],
            [t.c, t.a],
          ].every(
            ([q, r]) =>
              new Vector3().subVectors(r, q).cross(new Vector3().subVectors(hit, q)).dot(n) >= -1e-9,
          )
          if (!inside) continue
          first = far
          front = turn < 0
        }
        if (!front) gaps.push(`${x.toFixed(2)}, ${y.toFixed(2)}, slant ${slant}`)
        looks++
      }
  assert.deepEqual(gaps, [])
  assert.ok(looks > 700)
})

/** A loader that hands out the packed files and counts what was asked for. */
function loaderFor(t: TestContext, asked: string[] = []) {
  const loader = new GLTFLoader()
  t.mock.method(loader, 'loadAsync', async (path: string) => {
    const name = path.replace(/^.*village\/|\.glb$/g, '')
    asked.push(name)
    return { scene: await open(name) }
  })
  return loader
}

test('the outline of a building stands until its file lands, then one draw replaces it', async (t) => {
  const asked: string[] = []
  const v = createVillage(
    [{ kind: 'depot', x: 5, y: 1, z: -3, yaw: 0.4, seed: 2 }],
    false,
    loaderFor(t, asked),
  )
  assert.ok(v.root.getObjectByName('village/lime'), 'the outline')
  await v.ready
  assert.equal(v.root.getObjectByName('village/lime'), undefined)
  const lod = v.root.getObjectByName('Town')
  assert.ok(lod instanceof LOD)
  const camera = new PerspectiveCamera(40, 1.6, 0.1, 2000)
  const shown = (z: number) => {
    camera.position.set(5, 8, z)
    camera.lookAt(5, 4, -3)
    camera.updateMatrixWorld()
    v.setDetail(1200, true)
    lod.update(camera)
    return lod.children.filter((m) => m.visible).map((m) => m.name)
  }
  assert.deepEqual(shown(900), ['Depot_Satin_far'])
  assert.deepEqual(shown(210), ['Depot_Satin_middle'])
  assert.deepEqual(asked, ['town'], 'close detail waits until the camera comes near')
  for (let i = 0; i < 3; i++) shown(22)
  await v.settled()
  assert.deepEqual(shown(22), ['Depot_Satin_full'])
  assert.deepEqual(asked, ['town', 'town-detail'])
  const [full] = lod.children.filter((m) => m.visible) as InstancedMesh[]
  assert.equal(full.count, 1)
  assert.ok(PIECE_COST.depot && PIECE_COST.depot <= 1)
  v.dispose()
  assert.equal(v.root.children.length, 0)
})

test('the packed buildings set their share of a layout, a house by its dearest variant', async () => {
  const base = await whole('town')
  for (const kind of Object.keys(budget) as TownKind[]) {
    const { pivot } = town.models[kind] ?? {}
    const costs = [pivot ?? []].flat().map((name) => {
      const count = (level: Level) => mesh(base, name, level).geometry.getAttribute('position').count
      return count('Mid') + count('Far')
    })
    const share = Math.max(...costs) / 54000
    // A bench weighs what the one in code does on other land, to a thousandth of a station.
    if (kind === 'bench') near(PIECE_COST.bench ?? 0, share, 0.001)
    else assert.equal(PIECE_COST[kind], share, `${kind} ${costs}`)
  }
})

test('a bench in Appalachia is the seat of the depot, and stays the coded one elsewhere', async (t) => {
  const spot = [{ kind: 'bench', x: 5, y: 1, z: -3, yaw: 0.4, seed: 2 }] as const
  const here = createVillage([...spot], false, loaderFor(t), undefined, true)
  await here.ready
  const lod = here.root.getObjectByName('Town')
  assert.ok(lod instanceof LOD)
  assert.ok(lod.children.some((m) => m.name.startsWith('Seat_Satin')))
  const asked: string[] = []
  const away = createVillage([...spot], false, loaderFor(t, asked))
  await away.ready
  assert.equal(away.root.getObjectByName('Town'), undefined)
  assert.deepEqual(asked, [])
})

test('the lamps and lit windows of a modelled depot light what stands round them', async (t) => {
  const centre = new Vector3(100, 5, -40)
  const v = createVillage(
    [{ kind: 'depot', x: centre.x, y: centre.y, z: centre.z, yaw: 0.6 }],
    false,
    loaderFor(t),
  )
  await v.ready
  const lamps = new Lamplight()
  lamps.gather(v.root)
  const bulbs = lamps.still.filter((l) => l.face.y === -1)
  const windows = lamps.still.filter((l) => l.face.y === 0)
  assert.equal(bulbs.length + windows.length, lamps.still.length)
  assert.equal(bulbs.length, 14, 'nine under the canopy, four by the doors and one on the end')
  assert.ok(windows.length >= 8, `${windows.length} windows`)
  for (const { at, face, along } of lamps.still) {
    assert.ok(Math.hypot(at.x - centre.x, at.z - centre.z) < 20)
    assert.ok(at.y > 6 && at.y < 14)
    if (face.y) continue
    near(face.length(), 1)
    near(face.dot(along), 0)
    assert.ok(at.clone().sub(centre).dot(face) > 0, 'a window lights the yard, not its room')
  }
  lamps.dispose()
  v.dispose()
})

test('a depot that lands after the table opened says so, and its lamps are there to gather', async (t) => {
  const loader = loaderFor(t)
  const load = loader.loadAsync
  let land = () => {}
  const held = new Promise<void>((resolve) => {
    land = resolve
  })
  loader.loadAsync = async (url: string) => {
    await held
    return load.call(loader, url)
  }
  const v = createVillage([{ kind: 'depot', x: 0, y: 5, z: 0 }], false, loader, 20)
  await v.ready
  assert.equal(v.whole, false)
  const lamps = new Lamplight()
  lamps.gather(v.root)
  assert.equal(lamps.still.length, 9, 'the bulbs of the outline')
  land()
  await v.arrived
  assert.equal(v.whole, true)
  lamps.gather(v.root)
  assert.ok(lamps.still.length > 20, `${lamps.still.length} lamps`)
  lamps.dispose()
  v.dispose()
})

test('the finish finds every place it changes in the shader of three.js', () => {
  const night = { value: 0 }
  const source = { clone: () => ({}) } as unknown as MeshStandardMaterial
  const m = townFinish(source, night)
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: ShaderLib.standard.vertexShader,
    fragmentShader: ShaderLib.standard.fragmentShader,
  }
  m.onBeforeCompile(shader as never, undefined as never)
  assert.equal(shader.uniforms.lampNight, night)
  assert.match(shader.vertexShader, /vLamp = vec4\(color\.rgb, kind\)/)
  assert.match(
    shader.fragmentShader,
    /<lights_fragment_end>.*if \(glass\).*reflectedLight\.directSpecular =.*vec3 totalSpecular/s,
  )
  for (const mark of ['bool glass = vLamp', 'tungsten \\* vLamp\\.r \\* lampNight', 'float wood ='])
    assert.match(shader.fragmentShader, new RegExp(mark))
})
