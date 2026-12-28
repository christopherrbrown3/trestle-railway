import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { type TestContext, test } from 'node:test'
import { NodeIO, type Root } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import {
  Box3,
  Color,
  type Group,
  type InstancedMesh,
  LOD,
  Matrix4,
  Mesh,
  type MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  ShaderLib,
  type Sprite,
  Texture,
  Triangle,
  Vector3,
} from 'three'
import { MeshoptDecoder as LoaderDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { placePiece, RAIL_TOP, SCENERY, siteProblem } from '../src/editor/scenery.ts'
import { PIECE_COST } from '../src/library/layout.ts'
import { GAUGES, type Gauge, RailGraph } from '../src/rail/index.ts'
import { soft } from '../src/stock/soft.ts'
import { DENSITY, FULL_TRIANGLES, type TracksideKind } from '../src/village/appalachian/trackside.ts'
import { createVillage, type VillagePlacement, villageFootprints } from '../src/village/index.ts'
import { clearings, Field, surfaceY } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { legible } from '../tools/squeeze.mjs'

const kinds = ['tank', 'signal', 'mailcart', 'crossbuck'] as const satisfies TracksideKind[]
const pivots = { tank: 'Tank', signal: 'Signal', mailcart: 'Mailcart', crossbuck: 'Crossbuck' }
const files = ['trackside', 'trackside-detail'] as const
const levels = ['Full', 'Mid', 'Far'] as const
type Level = (typeof levels)[number]
/** Section 3.2 of the expansion plan, in station equivalents of 54,000 vertices. */
const caps = { tank: 0.15, signal: 0.03, mailcart: 0.015, crossbuck: 0.011 }
const triangles = {
  tank: { Full: 52000, Mid: 4400, Far: 1700 },
  signal: { Full: 12000, Mid: 900, Far: 320 },
  crossbuck: { Full: 3200, Mid: 320, Far: 120 },
  mailcart: { Full: 18000, Mid: 850, Far: 110 },
}
/** The largest train that can pass: the Northern, half its width and its height over the rail. */
const northern = { half: 1.7, height: 4.88 }

const read = (name: string) => readFileSync(new URL(`../public/village/${name}.glb`, import.meta.url))
const near = (a: number, b: number, epsilon = 1e-4) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} should be within ${epsilon} of ${b}`)

// The packed geometry, read once: positions and triangles for each piece and level.
type Shape = { points: Vector3[]; codes: number[]; faces: [number, number, number][] }
const packed = (async () => {
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const roots = {} as Record<(typeof files)[number], Root>
  for (const name of files) roots[name] = (await io.readBinary(legible(read(name)))).getRoot()
  const shapes = {} as Record<TracksideKind, Record<Level, Shape>>
  for (const kind of kinds) {
    const blank = (): Shape => ({ points: [], codes: [], faces: [] })
    shapes[kind] = { Full: blank(), Mid: blank(), Far: blank() }
  }
  for (const name of files) {
    for (const node of roots[name].listNodes()) {
      const mesh = node.getMesh()
      if (!mesh) continue
      const [pivot, , level = 'Full'] = node.getName().split('_')
      const kind = kinds.find((k) => pivots[k] === pivot)
      assert.ok(kind, node.getName())
      const shape = shapes[kind][level as Level]
      // One mesh, one material and so one draw for each piece and level.
      assert.equal(shape?.points.length, 0, node.getName())
      assert.equal(mesh.listPrimitives().length, 1)
      const [prim] = mesh.listPrimitives()
      const position = prim.getAttribute('POSITION')
      const index = prim.getIndices()?.getArray()
      assert.ok(position && index)
      for (const key of ['COLOR_0', 'NORMAL', 'TEXCOORD_0'])
        assert.equal(prim.getAttribute(key)?.getCount(), position.getCount(), node.getName())
      const colour = prim.getAttribute('COLOR_0')
      assert.equal(colour?.getElementSize(), 4)
      for (let i = 0; i < position.getCount(); i++) {
        shape.points.push(new Vector3().fromArray(position.getElement(i, [])))
        shape.codes.push(colour.getElement(i, [])[3] * 255)
      }
      for (let i = 0; i < index.length; i += 3)
        shape.faces.push([index[i], index[i + 1], index[i + 2]])
    }
  }
  const mark = roots.trackside.listNodes().find((node) => node.getName() === 'TankLamp')
  assert.ok(mark)
  return { roots, shapes, lamp: new Vector3().fromArray(mark.getTranslation()) }
})()

test('the packed pair holds every piece at three levels with half-size maps in the base file', async (t) => {
  const { roots } = await packed
  let total = 0
  for (const name of files) {
    const bytes = read(name)
    total += bytes.length
    const json = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)))
    assert.deepEqual([...json.extensionsRequired].sort(), [
      'KHR_mesh_quantization',
      'KHR_meshopt_compression',
      'KHR_texture_basisu',
    ])
    for (const part of [...json.buffers, ...json.images]) assert.equal(part.uri, undefined)
    const detail = name === 'trackside-detail'
    const wanted = kinds
      .flatMap((kind) =>
        (detail ? [''] : ['_Mid', '_Far']).map((level) => `${pivots[kind]}_Satin${level}`),
      )
      .sort()
    assert.equal(roots[name].listMaterials().length, 1, 'one material, and so one shader program')
    const nodes = roots[name].listNodes()
    assert.deepEqual(
      nodes
        .filter((n) => n.getMesh())
        .map((n) => n.getName())
        .sort(),
      wanted,
    )
    // Every piece stands on its own origin, so an instance needs only its placement. The
    // marks tell the game where the lamps hang.
    const marks: string[] = []
    for (const node of nodes) {
      if (node.getWorldMatrix().every((x, i) => x === (i % 5 === 0 ? 1 : 0))) continue
      assert.equal(node.getMesh(), null, node.getName())
      marks.push(`${node.getParentNode()?.getName()}/${node.getName()}`)
    }
    assert.deepEqual(marks.sort(), ['Signal/SignalLower', 'Signal/SignalUpper', 'Tank/TankLamp'])
    const sizes: Record<string, number> = {}
    for (const map of roots[name].listTextures()) {
      assert.equal(map.getMimeType(), 'image/ktx2')
      const image = map.getImage()
      assert.ok(image)
      const ktx = new DataView(image.buffer, image.byteOffset, image.byteLength)
      const size = ktx.getUint32(20, true)
      assert.equal(ktx.getUint32(24, true), size)
      assert.equal(ktx.getUint32(40, true), Math.log2(size) + 1, 'a full mip chain')
      sizes[map.getName()] = size
    }
    assert.deepEqual(
      sizes,
      detail
        ? { Color: 2048, Relief: 1024, Surface: 1024 }
        : { Color: 1024, Relief: 512, Surface: 512 },
    )
    t.diagnostic(`${name}.glb ${bytes.length} bytes`)
  }
  assert.ok(total <= 3.75 * 1024 * 1024, `${total} bytes`)
})

test('every level fits its editor footprint, its triangle budget and the measured piece cost', async (t) => {
  const { shapes } = await packed
  for (const kind of kinds) {
    const { width, depth, height } = villageFootprints[kind]
    for (const level of levels) {
      const { points, faces } = shapes[kind][level]
      const { min, max } = new Box3().setFromPoints(points)
      assert.ok(min.x >= -width / 2 && max.x <= width / 2, `${kind} ${level} x`)
      assert.ok(min.z >= -depth / 2 && max.z <= depth / 2, `${kind} ${level} z`)
      // Footings go into the ground. The cart stands on it.
      assert.ok(max.y <= height && min.y >= (kind === 'mailcart' ? -0.02 : -0.5))
      assert.ok(min.y <= 0.01, `${kind} ${level} floats`)
      assert.ok(faces.length <= triangles[kind][level], `${kind} ${level} ${faces.length}`)
      const tri = new Triangle()
      for (const [a, b, c] of faces) {
        tri.set(points[a], points[b], points[c])
        assert.ok(tri.getArea() > 0, `${kind} ${level} has an empty triangle`)
      }
    }
    const cost = PIECE_COST[kind]
    const held = shapes[kind].Mid.points.length + shapes[kind].Far.points.length
    assert.equal(cost, held / 54000, `${kind} holds ${held} vertices`)
    assert.ok(cost <= caps[kind])
    t.diagnostic(
      `${kind}: ${levels.map((l) => `${l} ${shapes[kind][l].faces.length}`).join(', ')} triangles, ${held} vertices`,
    )
  }
})

test('the middle and far levels keep the outline of the full one', async (t) => {
  const { shapes } = await packed
  const direction = new Vector3()
  const extent = (points: Vector3[]) => {
    let max = -Infinity
    for (const p of points) max = Math.max(max, p.dot(direction))
    return max
  }
  for (const kind of kinds) {
    const worst = { Mid: 0, Far: 0 }
    for (let elevation = 0; elevation <= 180; elevation += 5) {
      for (let azimuth = 0; azimuth < 360; azimuth += 5) {
        direction.setFromSphericalCoords(1, (elevation * Math.PI) / 180, (azimuth * Math.PI) / 180)
        const full = extent(shapes[kind].Full.points)
        for (const level of ['Mid', 'Far'] as const)
          worst[level] = Math.max(worst[level], Math.abs(full - extent(shapes[kind][level].points)))
      }
    }
    t.diagnostic(`${kind} outline drift in metres, middle ${worst.Mid}, far ${worst.Far}`)
    assert.ok(worst.Mid <= 0.02 && worst.Far <= 0.1, kind)
  }
})

test('the vertex alpha tells paint from bare stock and lamps from both, at every level', async () => {
  const { shapes, lamp } = await packed
  for (const kind of kinds) {
    for (const level of levels) {
      const { points, codes, faces } = shapes[kind][level]
      const count = [0, 0, 0, 0]
      let open = 0
      for (const [i, code] of codes.entries()) {
        near(code, Math.round(code), 1e-3)
        const what = Math.floor(Math.round(code) / 64)
        count[what]++
        if (what > 1 || Math.round(code) % 64 === 0) continue
        // Only the tank has a work lamp, and a corner that sees it lies within its 7 m reach.
        assert.ok(kind === 'tank' && points[i].distanceTo(lamp) < 7.4, `${kind} ${level}`)
        open++
      }
      assert.ok(count[0] && count[1], `${kind} ${level} has both bare stock and paint`)
      assert.equal(count[2] > 0, kind === 'tank' || kind === 'signal')
      assert.equal(count[3] > 0, kind === 'signal', 'only a signal head takes a colour')
      // Most of the tank turns away from the lamp or hides behind its own timbers.
      if (kind === 'tank') assert.ok(open > codes.length * 0.05 && open < codes.length * 0.6)
      // A face that mixed lamp and paint would read its code halfway between the two.
      for (const face of faces) assert.equal(new Set(face.map((i) => codes[i] >= 127.5)).size, 1)
    }
  }
})

function site(gauge: Gauge) {
  const layout: Layout = {
    ...emptyLayout('Site'),
    version: 2,
    gauge,
    width: 600,
    depth: 420,
  }
  for (const sign of [-1, 1])
    layout.network.nodes.push({ id: `end${sign}`, x: sign * 95, y: 5.51, z: 0 })
  layout.network.tracks.push({ id: 'road', a: 'end-1', b: 'end1', structure: 'ground' })
  const graph = new RailGraph(layout.network)
  return { layout, graph, field: new Field(layout, graph) }
}

/** The shortest reach from the centre line at which the editor still accepts the piece. */
function closest(kind: TracksideKind, gauge: Gauge) {
  const { layout, graph, field } = site(gauge)
  for (let z = 1; z < 20; z += 0.05) {
    const spot = Math.round(z * 100) / 100
    const probe = { id: 'probe', kind, x: 0, z: spot, yaw: Math.PI, scale: 1, lift: 0, seed: 1 }
    if (siteProblem(layout, field, probe)) continue
    const piece = placePiece(layout, field, graph, { kind, x: 0, z: spot, yaw: Math.PI })
    return { piece, y: surfaceY(new Field(layout, graph), piece) }
  }
  assert.fail(`no room for a ${kind}`)
}

for (const gauge of ['standard', 'metre'] as const) {
  test(`${gauge}: the raised spout reaches the clearance line above a passing Northern`, async (t) => {
    const { shapes } = await packed
    const { layout, graph, field } = site(gauge)
    const facing = placePiece(layout, field, graph, { kind: 'tank', x: 0, z: 9 })
    near(Math.abs(facing.yaw), Math.PI, 0.001)
    const { piece, y } = closest('tank', gauge)
    const clear = Math.max(GAUGES[gauge].clear, SCENERY.tank.clear)
    const rail = 5.51
    let tip = Infinity
    let under = Infinity
    for (const level of levels) {
      for (const p of shapes.tank[level].points) {
        const across = piece.z - p.z
        const over = y + p.y - rail
        assert.ok(across >= clear - 0.001, `${level} reaches ${across} m from the centre line`)
        assert.ok(across > northern.half + 0.8)
        tip = Math.min(tip, across)
        // Whatever leans over the ballast shoulder and the walkway beside it.
        if (across < 3.4) under = Math.min(under, over)
      }
    }
    t.diagnostic(`${gauge}: tip ${tip.toFixed(3)} m out, ${under.toFixed(3)} m over the rail`)
    // A stowed spout stands over the edge of the roadbed and clears the loading gauge.
    assert.ok(tip <= clear + 0.05, `the spout stops ${tip} m from the centre line`)
    assert.ok(under >= GAUGES[gauge].clearHeight && under >= northern.height + 0.7)
  })

  test(`${gauge}: signals, signs and carts stay outside the running clearance`, async () => {
    const { shapes } = await packed
    for (const kind of ['signal', 'crossbuck', 'mailcart'] as const) {
      const { piece } = closest(kind, gauge)
      const clear = Math.max(GAUGES[gauge].clear, SCENERY[kind].clear)
      for (const level of levels)
        for (const p of shapes[kind][level].points)
          assert.ok(piece.z - p.z >= clear - 0.001, `${kind} ${level}`)
    }
  })
}

test('the cart rests on the depot platform and the big pieces grade a level site', () => {
  const { layout, graph, field } = site('standard')
  const depot = placePiece(layout, field, graph, { kind: 'depot', x: 0, z: -9 })
  const graded = new Field(layout, graph, field)
  const cart = placePiece(layout, graded, graph, { kind: 'mailcart', x: 6, z: -4 })
  near(cart.lift, depot.lift)
  near(surfaceY(graded, cart), 5 + RAIL_TOP + 0.4)

  const slope = { ...emptyLayout('Slope'), version: 2 as const, gauge: 'standard' as const }
  slope.strokes.push({ x: -6, z: 40, radius: 22, delta: 12 })
  const bare = new RailGraph(slope.network)
  const before = new Field(slope, bare)
  for (const kind of ['tank', 'signal'] as const) {
    slope.pieces = []
    const { width, depth } = villageFootprints[kind]
    assert.deepEqual(clearings[kind], [width / 2, depth / 2])
    const piece = placePiece(slope, before, bare, { kind, x: 4, z: 40, yaw: 0.4 })
    const after = new Field(slope, bare)
    const y = surfaceY(after, piece)
    let steep = 0
    for (const sx of [-0.96, 0, 0.96]) {
      for (const sz of [-0.96, 0, 0.96]) {
        const lx = (sx * width) / 2
        const lz = (sz * depth) / 2
        const x = piece.x + lx * Math.cos(0.4) + lz * Math.sin(0.4)
        const z = piece.z - lx * Math.sin(0.4) + lz * Math.cos(0.4)
        steep = Math.max(steep, Math.abs(before.at(x, z) - before.at(piece.x, piece.z)))
        near(after.at(x, z), y, 0.03)
      }
    }
    assert.ok(steep > 0.3, `${kind} was tested on a slope of ${steep} m`)
  }
})

// Real packed geometry with one observable texture for each map, as Node has no transcoder.
async function parse(name: (typeof files)[number]) {
  const bytes = read(name)
  const loader = new GLTFLoader().setMeshoptDecoder(LoaderDecoder)
  const maps = new Map<number, Texture>()
  loader.register(() => ({
    name: 'KHR_texture_basisu',
    loadTexture: async (index: number) => {
      const map = maps.get(index) ?? new Texture()
      maps.set(index, map)
      return map
    },
  }))
  const { scene } = await loader.parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
  return scene
}

type Files = Partial<Record<(typeof files)[number], () => Promise<Group>>>
function loaderFor(t: TestContext, sources: Files = {}) {
  const loader = new GLTFLoader()
  const asked = { trackside: 0, 'trackside-detail': 0 }
  t.mock.method(loader, 'loadAsync', async (url: string) => {
    const name = files.find((f) => url === `./village/${f}.glb`)
    assert.ok(name, url)
    asked[name]++
    return { scene: await (sources[name] ?? (() => parse(name)))() }
  })
  return { loader, asked }
}
function deferred() {
  let resolve!: (scene: Group) => void
  const promise = new Promise<Group>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
/** Let the chain of promises behind a finished download run out. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0))

const at = (kind: TracksideKind, x = 0, seed = 1): VillagePlacement => ({
  kind,
  x,
  y: 0,
  z: 0,
  seed,
})
function lodOf(root: Object3D) {
  const lod = root.getObjectByName('Trackside')
  assert.ok(lod instanceof LOD)
  return lod
}
/** What is drawn right now: copies for each mesh name. */
const shown = (root: Object3D) =>
  Object.fromEntries(
    (lodOf(root).children as InstancedMesh[]).filter((m) => m.visible).map((m) => [m.name, m.count]),
  )
/** A camera `distance` metres out on +Z, for a picture 1,000 device pixels high. */
function look(distance: number, x = 0) {
  const camera = new PerspectiveCamera(40, 1.5, 0.1, 4000)
  camera.position.set(x, 3, distance)
  camera.lookAt(x, 3, 0)
  camera.updateMatrixWorld()
  return camera
}
const PIXELS = 1000
/** The distance at which a piece shows this many device pixels to the metre. */
const range = (density: number) => PIXELS / 2 / Math.tan((20 * Math.PI) / 180) / density

test('stand-ins hold the places until one request serves every copy as instances', async (t) => {
  const request = deferred()
  const { loader, asked } = loaderFor(t, { trackside: () => request.promise })
  const none = createVillage([{ kind: 'bench', x: 0, y: 0, z: 0 }], false, loader)
  await none.ready
  none.dispose()
  assert.equal(asked.trackside, 0, 'a village without these pieces downloads nothing')

  const pieces: VillagePlacement[] = [
    at('tank'),
    { ...at('tank', 30, 2), y: 2, z: -7, yaw: 1.2, scale: 1.3 },
    at('signal', 10),
    at('mailcart', 14),
    at('crossbuck', 18),
  ]
  const a = createVillage(pieces, false, loader)
  const b = createVillage([at('signal')], false, loader)
  const names = () => {
    const list = new Set<string>()
    a.root.traverse((m) => {
      if (m instanceof Mesh) list.add(m.name)
    })
    return list
  }
  assert.ok(names().has('village/matt'), 'stand-ins show while the file loads')
  assert.equal(a.root.getObjectByName('Trackside'), undefined)
  request.resolve(await parse('trackside'))
  await Promise.all([a.ready, b.ready])
  assert.equal(asked.trackside, 1)
  assert.equal(asked['trackside-detail'], 0)
  assert.ok(!names().has('village/matt'), 'stand-ins leave once the models arrive')
  assert.ok(names().has('village/shadow'), 'contact shade stays')

  a.setDetail(PIXELS, false)
  lodOf(a.root).update(look(60, 10))
  assert.deepEqual(shown(a.root), {
    Tank_Satin_middle: 2,
    Signal_Satin_middle: 1,
    Mailcart_Satin_middle: 1,
    Crossbuck_Satin_middle: 1,
  })
  const finishes = new Set((lodOf(a.root).children as InstancedMesh[]).map((m) => m.material))
  assert.equal(finishes.size, 1, 'all four pieces share one material')
  const tanks = lodOf(a.root).getObjectByName('Tank_Satin_middle') as InstancedMesh
  const second = new Matrix4()
  tanks.getMatrixAt(1, second)
  const wanted = new Matrix4()
    .makeTranslation(30, 2, -7)
    .multiply(new Matrix4().makeRotationY(1.2))
    .multiply(new Matrix4().makeScale(1.3, 1.3, 1.3))
  for (const [i, value] of wanted.elements.entries()) near(second.elements[i], value)
  // Copies in both villages draw the same buffers.
  const other = lodOf(b.root).getObjectByName('Signal_Satin_middle') as InstancedMesh
  const mine = lodOf(a.root).getObjectByName('Signal_Satin_middle') as InstancedMesh
  assert.equal(mine.geometry, other.geometry)
  assert.ok(mine.castShadow && mine.receiveShadow)
  a.dispose()
  b.dispose()
})

test('close detail loads once, near, after the first picture and only where it is allowed', async (t) => {
  const { loader, asked } = loaderFor(t)
  const v = createVillage([at('tank')], false, loader)
  await v.ready
  const lod = lodOf(v.root)
  const picture = async (distance: number, full = true) => {
    v.setDetail(PIXELS, full)
    lod.update(look(distance))
    await settle()
  }
  // A phone, or Economy: the middle level is the finest, however close.
  for (let i = 0; i < 4; i++) await picture(8, false)
  assert.equal(asked['trackside-detail'], 0)
  assert.ok(shown(v.root).Tank_Satin_middle)
  // Allowed, but across the valley.
  for (let i = 0; i < 3; i++) await picture(range(DENSITY.full / 2) * 1.2)
  assert.equal(asked['trackside-detail'], 0)
  // On the way in it is fetched before it is needed.
  await picture(range(DENSITY.full / 2) * 0.9)
  assert.equal(asked['trackside-detail'], 1)
  await settle()
  await picture(20)
  await picture(20)
  assert.deepEqual(shown(v.root), { Tank_Satin_full: 1 })
  assert.equal(asked['trackside-detail'], 1)
  // Turning the quality down goes back to the middle level at once.
  await picture(20, false)
  assert.ok(shown(v.root).Tank_Satin_middle)
  v.dispose()

  const fresh = createVillage([at('tank')], false, loader)
  await fresh.ready
  fresh.setDetail(PIXELS, true)
  lodOf(fresh.root).update(look(8))
  assert.equal(asked['trackside-detail'], 1, 'never in the first picture of a board')
  fresh.dispose()
})

test('an edit made close up keeps the close detail, from its first picture and without a download', async (t) => {
  const { loader, asked } = loaderFor(t)
  const before = createVillage([at('tank')], false, loader)
  await before.ready
  for (let i = 0; i < 4; i++) {
    before.setDetail(PIXELS, true)
    lodOf(before.root).update(look(12))
    await before.settled()
  }
  assert.deepEqual(shown(before.root), { Tank_Satin_full: 1 })
  // The editor builds the new table beside the old one, then drops the old one.
  const after = createVillage([at('tank'), at('mailcart', 6)], false, loader)
  await after.ready
  before.dispose()
  after.setDetail(PIXELS, true)
  lodOf(after.root).update(look(12))
  assert.deepEqual(shown(after.root), { Tank_Satin_full: 1, Mailcart_Satin_full: 1 })
  assert.deepEqual(asked, { trackside: 1, 'trackside-detail': 1 })
  after.dispose()
})

test('levels follow the size on screen, hold at the edges and spend the full detail nearest first', async (t) => {
  const { loader } = loaderFor(t)
  const v = createVillage([at('signal')], false, loader)
  await v.ready
  const lod = lodOf(v.root)
  const step = async (distance: number) => {
    v.setDetail(PIXELS, true)
    lod.update(look(distance))
    await settle()
    const [name] = Object.keys(shown(v.root))
    return name.split('_')[2]
  }
  for (let i = 0; i < 6; i++) await step(30)
  assert.equal(await step(30), 'full')
  // The edge sits a tenth apart for going and coming, so a camera at rest there never flickers.
  assert.equal(await step(range(DENSITY.full) * 1.05), 'full')
  assert.equal(await step(range(DENSITY.full) * 1.15), 'middle')
  assert.equal(await step(range(DENSITY.full) * 0.95), 'middle')
  assert.equal(await step(range(DENSITY.full) * 0.85), 'full')
  assert.equal(await step(range(DENSITY.middle) * 1.05), 'middle')
  assert.equal(await step(range(DENSITY.middle) * 1.15), 'far')
  assert.equal(await step(range(DENSITY.middle) * 0.95), 'far')
  assert.equal(await step(range(DENSITY.middle) * 0.85), 'middle')
  // The water's mirrored, obliquely clipped camera keeps the picks of the picture it belongs to.
  const mirror = look(range(DENSITY.middle) * 2)
  mirror.projectionMatrix.elements[2] = 0.1
  lod.update(mirror)
  assert.ok(shown(v.root).Signal_Satin_middle)
  v.dispose()

  // Nine tanks in a row, all large enough for full detail. The nearest take the triangles.
  const row = createVillage(
    Array.from({ length: 9 }, (_, i) => ({ ...at('tank'), z: -i * 3 })),
    false,
    loader,
  )
  await row.ready
  const yard = lodOf(row.root)
  for (let i = 0; i < 6; i++) {
    row.setDetail(PIXELS, true)
    yard.update(look(16))
    await settle()
  }
  const { Tank_Satin_full: close, Tank_Satin_middle: rest } = shown(row.root)
  const { shapes } = await packed
  assert.equal(close, Math.floor(FULL_TRIANGLES / shapes.tank.Full.faces.length))
  assert.equal(close + rest, 9)
  const first = new Matrix4()
  const mesh = yard.getObjectByName('Tank_Satin_full') as InstancedMesh
  const depths = Array.from({ length: close }, (_, i) => {
    mesh.getMatrixAt(i, first)
    return first.elements[14]
  })
  near(Math.min(...depths), -(close - 1) * 3)
  row.dispose()
})

test('paint and aspects repeat for a seed, whatever else stands on the board', async (t) => {
  const { loader } = loaderFor(t)
  const colours = async (pieces: VillagePlacement[]) => {
    const v = createVillage(pieces, false, loader)
    await v.ready
    const mesh = lodOf(v.root).getObjectByName('Signal_Satin_middle') as InstancedMesh
    const list = Array.from({ length: mesh.count }, (_, i) => {
      const c = new Color()
      mesh.getColorAt(i, c)
      return c.toArray().map((x) => Math.round(x * 1000) / 1000)
    })
    v.dispose()
    return list
  }
  const row = Array.from({ length: 60 }, (_, i) => at('signal', i * 9, i + 1))
  const colour = await colours(row)
  assert.deepEqual(await colours(row), colour)
  assert.deepEqual(await colours([at('tank', -90, 7), ...row]), colour)
  // Two more in red says approach. What is left is the shade of the paint.
  const paint = colour.map(([r, g, b]) => [r >= 2 ? r - 2 : r, g, b])
  assert.ok(new Set(paint.map(String)).size > 50, 'every signal has weathered a little differently')
  assert.ok(paint.flat().every((x) => x > 0.88 && x < 1.12))
  const clear = colour.filter(([r]) => r < 2).length
  assert.ok(clear > 30 && clear < 54, `${clear} of 60 show clear`)
})

test('night lights the lamps through anchors that this version of three still has', async (t) => {
  const { loader } = loaderFor(t)
  const v = createVillage([at('tank'), at('signal', 12)], false, loader)
  await v.ready
  const { vertexShader, fragmentShader } = ShaderLib.standard
  const mesh = lodOf(v.root).getObjectByName('Tank_Satin_middle') as InstancedMesh
  const material = mesh.material as MeshStandardMaterial
  assert.ok(material.vertexColors)
  const shader = { uniforms: {}, vertexShader, fragmentShader } as unknown as Parameters<
    MeshStandardMaterial['onBeforeCompile']
  >[0]
  material.onBeforeCompile(shader, undefined as never)
  const anchors = ['color', 'uv_pars', 'color_pars', 'normal_pars']
  for (const gone of anchors.flatMap((a) => [`#include <${a}_vertex>`, `#include <${a}_fragment>`]))
    assert.ok(!(shader.vertexShader + shader.fragmentShader).includes(gone), gone)
  // A sliver of a face reads its own paint, shade and normal, never what lies beside them.
  for (const stage of [shader.vertexShader, shader.fragmentShader])
    for (const inside of [
      'vec2 vMapUv',
      'vec2 vNormalMapUv',
      'vec3 vNormal',
      'vec4 vColor',
      'vec4 vLamp',
    ])
      assert.ok(stage.includes(`centroid varying ${inside};`), inside)
  assert.ok(shader.vertexShader.includes('uniform float lampNight, lampLit'))
  assert.ok(shader.fragmentShader.includes('totalEmissiveRadiance +='))
  const { lampNight, lampLit, lampAt } = shader.uniforms
  near(lampAt.value.distanceTo((await packed).lamp), 0, 1e-3)
  v.setNight(0.2)
  assert.equal(lampNight.value, 0, 'dark until late dusk')
  v.setNight(0.625)
  near(lampNight.value, 0.5)
  v.setNight(1)
  assert.equal(lampNight.value, 1)
  assert.equal(lampLit.value, 1)
  // Where the film lays the lamp's light over the picture the frame adds none, but the lamp burns.
  v.setNight(1, false)
  assert.equal(lampNight.value, 1)
  assert.equal(lampLit.value, 0)
  v.dispose()
})

test('after dark a lamp that shines toward the camera wears a halo in front of it', async (t) => {
  const { loader } = loaderFor(t)
  const placed = { ...at('signal', 12, 3), y: 2, z: -5, yaw: 1.1, scale: 1.2 }
  const v = createVillage([at('tank'), placed, at('mailcart', 20)], false, loader)
  await v.ready
  const halos = (v.root.getObjectByName('Trackside halos')?.children ?? []) as Sprite[]
  assert.equal(halos.length, 3, 'one for the tank and one for each head')
  // Each keeps where its lamp hangs, for the light thrown around it (src/view/lamplight.ts).
  const [hung] = halos.filter((h) => h.name === 'TankLamp')
  assert.ok(hung.userData.lamp.y > 3.5 && hung.userData.lamp.y < 4.2)
  /** The halos in a picture from here, the highest first. */
  const from = (eye: Vector3, night = 1) => {
    const camera = new PerspectiveCamera(40, 1.5, 0.1, 1e6)
    camera.position.copy(eye)
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    v.setNight(night)
    v.setDetail(PIXELS, false)
    lodOf(v.root).update(camera)
    return halos.filter((h) => h.visible).sort((a, b) => b.position.y - a.position.y)
  }
  /** The lamp behind a halo, which floats 0.6 m from it on the way to the eye. */
  const behind = ({ position }: Sprite, eye: Vector3) =>
    position.clone().addScaledVector(eye.clone().sub(position).normalize(), -0.6)

  // The heads look along the signal's own +X, which the placement turns by its yaw.
  const ahead = new Vector3(1, 0, 0).applyAxisAngle(new Vector3(0, 1, 0), 1.1)
  const base = new Vector3(12, 2, -5)
  const front = base.clone().addScaledVector(ahead, 400).setY(9)
  const rear = base.clone().addScaledVector(ahead, -400).setY(9)
  const ofSignal = (h: Sprite) => h.position.x > 9
  assert.equal(from(front, 0.2).length, 0, 'none by day')
  const [upper, lower, ...rest] = from(front).filter(ofSignal)
  assert.ok(upper && lower && rest.length === 0)
  const [high, low] = [behind(upper, front), behind(lower, front)]
  near(high.y - low.y, 1.86 * 1.2, 0.01)
  for (const lamp of [high, low]) {
    const reach = lamp.clone().sub(base).setY(0)
    assert.ok(reach.dot(ahead) > 0.4 * 1.2 && reach.length() < 0.6 * 1.2, reach.toArray().join())
  }
  near(lower.material.opacity, 1)
  assert.ok(!from(rear).some(ofSignal), 'nothing shows from behind')
  from(front, 0.625)
  near(lower.material.opacity, 0.5)
  near(lower.scale.x, 2 * 1.2, 0.01)

  // The lower head holds stop. The upper one glows in the aspect its lens shows.
  const [red, glow] = [lower.material.color, upper.material.color]
  assert.ok(red.r > 5 * red.g)
  const lens = new Color()
  ;(lodOf(v.root).getObjectByName('Signal_Satin_middle') as InstancedMesh).getColorAt(0, lens)
  assert.equal(glow.g > glow.r, lens.r < 2)

  // Close up it still stands before the hood, but as wide in the picture as the black disc
  // behind the lens, which stays black.
  const eye = low.clone().addScaledVector(ahead, 3)
  from(eye)
  near(lower.position.distanceTo(eye), 2.4)
  near(lower.scale.x / 2.4, (0.95 * 1.2) / 3)

  // The tank's lamp hangs under its shade on the front posts and shines down the frame.
  const yard = new Vector3(0, 3, 300)
  const [work] = from(yard).filter((h) => !ofSignal(h))
  const { x, y, z } = behind(work, yard)
  assert.ok(Math.abs(x) < 3 && y > 3.5 && y < 4.2 && z > 1.5 && z < 4.8, [x, y, z].join())
  assert.ok(!from(new Vector3(0, 300, 5)).includes(work), 'its shade hides it from above')

  let freed = 0
  let sheets = 0
  // Three colours of one picture, on the sheet every lamp of the game shares, which stays.
  const flare = soft('flare')
  for (const { material } of halos) {
    assert.equal(material.map, flare)
    material.addEventListener('dispose', () => freed++)
  }
  const gone = () => sheets++
  flare.addEventListener('dispose', gone)
  v.dispose()
  flare.removeEventListener('dispose', gone)
  assert.deepEqual([freed, sheets], [3, 0])
  assert.equal(v.root.children.length, 0)
})

test('a stalled file is given up on after its grace, and what lands late still arrives', async (t) => {
  const request = deferred()
  const { loader } = loaderFor(t, { trackside: () => request.promise })
  const v = createVillage([at('tank')], false, loader, 25)
  await v.ready
  assert.ok(v.root.getObjectByName('village/matt'), 'the board opens with the stand-in')
  request.resolve(await parse('trackside'))
  await settle()
  assert.ok(shown(v.root).Tank_Satin_middle)
  assert.equal(v.root.getObjectByName('village/matt'), undefined)
  v.dispose()
})

test('the last village to leave frees both files, and a late one frees what arrives after it', async (t) => {
  const scenes: Group[] = []
  const keep = (name: (typeof files)[number]) => async () => {
    const scene = await parse(name)
    scenes.push(scene)
    return scene
  }
  const { loader } = loaderFor(t, {
    trackside: keep('trackside'),
    'trackside-detail': keep('trackside-detail'),
  })
  const a = createVillage([at('mailcart')], false, loader)
  const b = createVillage([at('mailcart', 4)], false, loader)
  await Promise.all([a.ready, b.ready])
  for (let i = 0; i < 6; i++) {
    a.setDetail(PIXELS, true)
    lodOf(a.root).update(look(9))
    await settle()
  }
  assert.deepEqual(shown(a.root), { Mailcart_Satin_full: 1 })
  assert.equal(scenes.length, 2)
  let freed = 0
  const parts = new Set<object>()
  for (const scene of scenes) {
    scene.traverse((m) => {
      if (!(m instanceof Mesh)) return
      for (const part of [m.geometry, m.material.map, m.material.normalMap, m.material.roughnessMap])
        if (part) parts.add(part)
    })
  }
  for (const part of parts) (part as Texture).addEventListener('dispose', () => freed++)
  a.dispose()
  a.dispose()
  await settle()
  assert.equal(freed, 0, 'the other village still draws them')
  b.dispose()
  await settle()
  assert.equal(freed, parts.size)
  assert.equal(b.root.children.length, 0)

  const pending = deferred()
  const late = createVillage(
    [at('tank')],
    false,
    loaderFor(t, { trackside: () => pending.promise }).loader,
  )
  late.dispose()
  const scene = await parse('trackside')
  let count = 0
  for (const mesh of scene.getObjectsByProperty('isMesh', true) as Mesh[])
    mesh.geometry.addEventListener('dispose', () => count++)
  pending.resolve(scene)
  await late.ready
  await settle()
  assert.equal(count, 8)
  assert.equal(late.root.children.length, 0)
})

test('a missing file leaves the stand-ins, and missing detail leaves the middle level', async (t) => {
  const warnings = t.mock.method(console, 'warn', () => {})
  const fail = async (): Promise<Group> => {
    throw new Error('unavailable')
  }
  const broken = createVillage(
    [at('tank'), at('mailcart', 9)],
    false,
    loaderFor(t, { trackside: fail }).loader,
  )
  await broken.ready
  assert.equal(broken.root.getObjectByName('Trackside'), undefined)
  assert.ok(broken.root.getObjectByName('village/matt'))
  assert.equal(warnings.mock.callCount(), 1)
  broken.dispose()

  const { loader, asked } = loaderFor(t, { 'trackside-detail': fail })
  const v = createVillage([at('signal')], false, loader)
  await v.ready
  for (let i = 0; i < 8; i++) {
    v.setDetail(PIXELS, true)
    lodOf(v.root).update(look(9))
    await settle()
  }
  assert.ok(shown(v.root).Signal_Satin_middle)
  assert.equal(asked['trackside-detail'], 1, 'one failure is not asked for again every picture')
  assert.equal(warnings.mock.callCount(), 2)
  // The next table may try once more.
  const next = createVillage([at('signal')], false, loader)
  await next.ready
  v.dispose()
  for (let i = 0; i < 4; i++) {
    next.setDetail(PIXELS, true)
    lodOf(next.root).update(look(9))
    await next.settled()
  }
  assert.ok(shown(next.root).Signal_Satin_middle)
  assert.equal(asked['trackside-detail'], 2)
  next.dispose()
})
