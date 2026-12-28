import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { type TestContext, test } from 'node:test'
import {
  Box3,
  type Group,
  type InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  Texture,
  Vector3,
} from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { PIECE_COST } from '../src/library/index.ts'
import { FOLK, folkOf, seedFor } from '../src/village/appalachian/folk.ts'
import { DENSITY, ROOM } from '../src/village/appalachian/people.ts'
import { createVillage, type VillagePlacement } from '../src/village/index.ts'
import { laurelgap } from '../src/world/laurelgap.ts'

const bytes = readFileSync(new URL('../public/village/people.glb', import.meta.url))
const levels = ['Full', 'Mid', 'Far', 'Crowd'] as const
const caps = { Full: 6700, Mid: 1200, Far: 700, Crowd: 58 }
const nameOf = (who: string, level: string) => `${who[0].toUpperCase()}${who.slice(1)}_${level}`

async function parse() {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const map = new Texture()
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => map }))
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  return (await loader.parseAsync(data as ArrayBuffer, '')).scene
}
function loaderFor(t: TestContext, load: () => Promise<Group> = parse) {
  const loader = new GLTFLoader()
  const asked: string[] = []
  t.mock.method(loader, 'loadAsync', async (url: string) => {
    asked.push(url)
    return { scene: await load() }
  })
  return { loader, asked }
}
const at = (x: number, seed: number): VillagePlacement => ({
  kind: 'traveler',
  x,
  y: 0,
  z: 0,
  seed,
})
const town = (places: VillagePlacement[], loader: GLTFLoader, grace?: number) =>
  createVillage(places, false, loader, grace, true)
const crowdOf = (root: Group) => {
  const lod = root.getObjectByName('People')
  assert.ok(lod instanceof LOD)
  return lod
}
const shown = (root: Group) =>
  Object.fromEntries(
    (crowdOf(root).children as InstancedMesh[])
      .filter((m) => m.visible)
      .map((m) => [m.name, m.count]),
  )
/** A camera that sees a person at this many of 1,000 device pixels to the metre. */
function look(density: number, x = 0) {
  const camera = new PerspectiveCamera(40, 1.5, 0.1, 4000)
  const distance = 500 / Math.tan((20 * Math.PI) / 180) / density
  camera.position.set(x, 0.9, distance)
  camera.lookAt(x, 0.9, 0)
  camera.updateMatrixWorld()
  return camera
}

test('six people share one small file, one sheet and one material', async () => {
  assert.ok(bytes.length <= 560 * 1024, `${bytes.length} bytes`)
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
  assert.equal(json.materials.length, 1)
  assert.equal(json.images.length, 1)
  for (const part of [...json.buffers, ...json.images]) assert.equal(part.uri, undefined)
  assert.deepEqual(
    json.nodes.map((n: { name: string }) => n.name).sort(),
    FOLK.flatMap((who) => levels.map((level) => nameOf(who, level))).sort(),
  )
})

test('everyone stands on the ground at a human size, and simpler levels keep the outline', async () => {
  const scene = await parse()
  scene.updateMatrixWorld(true)
  for (const who of FOLK) {
    const boxes = levels.map((level) => {
      const mesh = scene.getObjectByName(nameOf(who, level))
      assert.ok(mesh instanceof Mesh)
      const triangles = (mesh.geometry.index?.count ?? 0) / 3
      assert.ok(triangles >= 30 && triangles <= caps[level], `${mesh.name}: ${triangles}`)
      return new Box3().setFromObject(mesh, true)
    })
    const [full, ...rest] = boxes
    const tall = full.max.y - full.min.y
    if (who === 'child') assert.ok(tall > 1.15 && tall < 1.35, `${who} is ${tall} m`)
    else assert.ok(tall > 1.6 && tall < 1.85, `${who} is ${tall} m`)
    assert.ok(Math.abs(full.min.y) < 0.012, `${who} floats at ${full.min.y}`)
    // The editor keeps a footprint of 1 m by 0.7 m clear for a traveller.
    assert.ok(Math.max(-full.min.x, full.max.x) < 0.5, who)
    assert.ok(full.max.z < 0.52 && full.min.z > -0.35, who)
    for (const [i, box] of rest.entries()) {
      // In a crowd a raised hand, a feather and what somebody carries are left out.
      const slack = [0.045, 0.09, 0.3][i]
      for (const end of ['min', 'max'] as const)
        assert.ok(box[end].distanceTo(full[end]) < slack, `${nameOf(who, levels[i + 1])} ${end}`)
      assert.ok(Math.abs(box.min.y - full.min.y) < 0.02, `${nameOf(who, levels[i + 1])} stands`)
    }
  }
})

test('a seed always brings the same person, and any person can be asked for', () => {
  for (const [i, who] of FOLK.entries()) {
    assert.equal(folkOf(i), who)
    for (const seed of [0, 5, 999_999, 123_457]) assert.equal(folkOf(seedFor(who, seed)), who)
  }
  const cast = laurelgap().pieces.filter((p) => p.kind === 'traveler')
  assert.deepEqual(new Set(cast.map((p) => folkOf(p.seed))), new Set(FOLK))
})

test('people pick a level by their size in the picture, one draw for each person and level', async (t) => {
  const { loader, asked } = loaderFor(t)
  const v = town([at(0, 0), at(1, 6), at(2, 3)], loader)
  assert.ok(v.root.children.length > 1, 'someone stands in while the models load')
  await v.ready
  assert.deepEqual(asked, ['./village/people.glb'])
  const lod = crowdOf(v.root)
  const see = (density: number) => {
    lod.update(look(density, 1))
    return shown(v.root)
  }
  v.setDetail(1000, true)
  assert.deepEqual(see(DENSITY.Full * 1.5), { Agent_Full: 2, Child_Full: 1 })
  assert.deepEqual(see(DENSITY.Mid * 1.5), { Agent_Mid: 2, Child_Mid: 1 })
  assert.deepEqual(see(DENSITY.Far * 1.5), { Agent_Far: 2, Child_Far: 1 })
  assert.deepEqual(see(DENSITY.Crowd * 1.5), { Agent_Crowd: 2, Child_Crowd: 1 })
  assert.deepEqual(see(DENSITY.Crowd / 1.5), {}, 'a speck is not worth a draw')
  // A phone never draws the close level.
  v.setDetail(1000, false)
  assert.deepEqual(see(DENSITY.Full * 1.5), { Agent_Mid: 2, Child_Mid: 1 })
  // Behind the camera nobody is drawn.
  lod.update(look(DENSITY.Full, 4000))
  assert.deepEqual(shown(v.root), {})
  v.dispose()
})

/** Triangles of everybody drawn, counting those drawn again for their shadow. */
const spent = (root: Group) =>
  (crowdOf(root).children as InstancedMesh[]).reduce((sum, m) => {
    const each = (m.geometry.index?.count ?? 0) / 3
    return m.visible ? sum + m.count * each * (m.castShadow ? 2 : 1) : sum
  }, 0)
const heads = (root: Group) => Object.values(shown(root)).reduce((a, b) => a + b, 0)

test('a packed platform gets plainer from the back, never thins out and keeps its budget', async (t) => {
  const { loader } = loaderFor(t)
  // As many as the layout budget of 20 stations lets anyone place.
  const most = Math.floor(20 / (PIECE_COST.traveler ?? 0))
  for (const count of [289, most]) {
    const row = Math.ceil(Math.sqrt(count))
    const crowd = Array.from({ length: count }, (_, i) => ({
      ...at(((i % row) - (row - 1) / 2) * 1.25, i),
      z: -Math.floor(i / row) * 1.25,
    }))
    const v = town(crowd, loader)
    await v.ready
    for (const [full, room] of [
      [true, ROOM.full],
      [false, ROOM.plain],
    ] as const)
      for (const height of [1000, 2160]) {
        v.setDetail(height, full)
        const camera = new PerspectiveCamera(60, 1.6, 0.1, 4000)
        // Walk in and back out. Every step keeps the budget, and a view that holds still settles.
        for (const z of [400, 120, 40, 14, 6, 14, 40, 120, 400]) {
          camera.position.set(0, 3 + z / 8, z)
          camera.lookAt(0, 1, -row * 0.6)
          camera.updateMatrixWorld()
          crowdOf(v.root).update(camera)
          const label = `${count} at ${z} m, ${height} px, ${full}`
          assert.ok(spent(v.root) <= room, `${label}: ${spent(v.root)}`)
          if (z >= 40) assert.equal(heads(v.root), count, label)
          for (let i = 0; i < 6; i++) crowdOf(v.root).update(camera)
          const first = shown(v.root)
          for (let i = 0; i < 3; i++) crowdOf(v.root).update(camera)
          assert.ok(spent(v.root) <= room, label)
          assert.deepEqual(shown(v.root), first, `${label} settles`)
        }
      }
    // Somebody the camera stands right before still has every fold.
    v.setDetail(1000, true)
    for (let i = 0; i < 6; i++) crowdOf(v.root).update(look(400))
    assert.ok(spent(v.root) <= ROOM.full)
    assert.ok(Object.keys(shown(v.root)).some((name) => name.endsWith('_Full')))
    v.dispose()
  }
})

test('the people of Laurel Gap all fit at their best level', async () => {
  const scene = await parse()
  const cast = laurelgap().pieces.filter((p) => p.kind === 'traveler')
  for (const [level, room] of [
    ['Full', ROOM.full],
    ['Mid', ROOM.plain],
  ] as const) {
    const all = cast.reduce((sum, p) => {
      const mesh = scene.getObjectByName(nameOf(folkOf(p.seed), level))
      return sum + (2 * ((mesh as Mesh).geometry.index?.count ?? 0)) / 3
    }, 0)
    assert.ok(all <= room, `${level}: ${all}`)
  }
})

test('somebody placed larger keeps their detail from further off', async (t) => {
  const { loader } = loaderFor(t)
  const v = town([{ ...at(0, 0), scale: 8 }], loader)
  await v.ready
  v.setDetail(800, true)
  const camera = new PerspectiveCamera(42, 1.6, 0.1, 4000)
  camera.position.set(0, 7, 550)
  camera.lookAt(0, 7, 0)
  camera.updateMatrixWorld()
  crowdOf(v.root).update(camera)
  assert.deepEqual(shown(v.root), { Agent_Mid: 1 })
  v.dispose()
})

test('a person stands where the layout puts them, at the scale of the placement', async (t) => {
  const { loader } = loaderFor(t)
  const v = town([{ ...at(7, 0), y: 3, z: -2, yaw: Math.PI / 2, scale: 2 }], loader)
  await v.ready
  v.setDetail(1000, true)
  const camera = look(50, 7)
  camera.position.y += 3
  camera.updateMatrixWorld()
  crowdOf(v.root).update(camera)
  const mesh = crowdOf(v.root).children.find((m) => m.visible) as InstancedMesh
  assert.equal(mesh.name, 'Agent_Full')
  const matrix = new Matrix4()
  mesh.getMatrixAt(0, matrix)
  mesh.geometry.computeBoundingBox()
  const box = (mesh.geometry.boundingBox as Box3).clone().applyMatrix4(matrix)
  assert.ok(Math.abs(box.min.y - 3) < 0.03)
  const tall = box.max.y - box.min.y
  assert.ok(tall > 3.3 && tall < 3.7, `${tall}`)
  const middle = box.getCenter(new Vector3())
  assert.ok(Math.hypot(middle.x - 7, middle.z + 2) < 0.35)
  v.dispose()
})

test('Alpine and winter layouts keep their own travellers and download nothing', async (t) => {
  const { loader, asked } = loaderFor(t)
  for (const winter of [false, true]) {
    const v = createVillage([at(0, 1)], winter, loader)
    await v.ready
    assert.equal(v.root.getObjectByName('People'), undefined)
    assert.ok(v.root.children.length)
    v.dispose()
  }
  assert.deepEqual(asked, [])
})

test('tables share the file, and the last to leave frees it', async (t) => {
  const scene = await parse()
  let freed = 0
  scene.traverse((m) => {
    if (m instanceof Mesh) m.geometry.addEventListener('dispose', () => freed++)
  })
  const { loader, asked } = loaderFor(t, async () => scene)
  const a = town([at(0, 1)], loader)
  const b = town([at(0, 2)], loader)
  await Promise.all([a.ready, b.ready])
  assert.equal(asked.length, 1)
  a.dispose()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(freed, 0)
  b.dispose()
  await new Promise((resolve) => setTimeout(resolve, 0))
  assert.equal(freed, FOLK.length * levels.length)
})

test('a missing or stalled file leaves the plain figures standing', async (t) => {
  const warn = t.mock.method(console, 'warn', () => {})
  const broken = town([at(0, 1)], loaderFor(t, () => Promise.reject(new Error('gone'))).loader)
  await broken.ready
  assert.equal(warn.mock.callCount(), 1)
  assert.equal(broken.root.getObjectByName('People'), undefined)
  assert.ok(broken.root.children.some((group) => group.children.length > 0))
  broken.dispose()
  const stalled = town([at(0, 1)], loaderFor(t, () => new Promise<Group>(() => {})).loader, 20)
  await stalled.ready
  stalled.dispose()
})
