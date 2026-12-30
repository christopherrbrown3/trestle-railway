import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BufferGeometry,
  CustomBlending,
  Group,
  type InstancedBufferGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MultiplyBlending,
  NormalBlending,
  OneFactor,
  OrthographicCamera,
  PerspectiveCamera,
  RawShaderMaterial,
  ShaderLib,
  Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
  type WebGLRenderer,
  ZeroFactor,
} from 'three'
import { placePiece, SCENERY } from '../src/editor/scenery.ts'
import { PIECE_COST, parseLayout } from '../src/library/index.ts'
import { RailGraph } from '../src/rail/index.ts'
import { ALLOWANCES, type Allowance } from '../src/stock/levels.ts'
import { fetchKit, type Kit, readDetail, type Shelf, type View } from '../src/view/kit.ts'
import { topography } from '../src/view/landscape.ts'
import type { Maps } from '../src/view/materials.ts'
import { planting, SAPLING, SPREAD } from '../src/view/planting.ts'
import { LEDGE_RADIUS, rocks } from '../src/view/stones.ts'
import { WOODS, woodland, woodsFor } from '../src/view/woodland.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Kind, Layout, Placement } from '../src/world/types.ts'
import { woodsLoader } from './fixtures/woods.ts'

/** Appalachian land has Laurel Gap's relief, so a wide stroke levels the board to 5 m. */
const board: Layout = {
  ...emptyLayout(),
  land: 'appalachian',
  gauge: 'standard',
  version: 2,
  strokes: [{ x: 0, z: 0, radius: 200, target: 5, delta: 0 }],
}
const graph = new RailGraph(board.network)
const ground = new Field(board, graph)
const piece = (kind: Kind, seed: number, x = 0, z = 0): Placement => ({
  id: `piece-${kind}-${seed}`,
  kind,
  seed,
  x,
  z,
  lift: 0,
  scale: 1,
  yaw: 0,
})
/** A square wood, seven metres from trunk to trunk. */
const wood = (side: number, kinds: readonly Kind[] = ['oak', 'maple', 'poplar', 'pine', 'birch']) =>
  Array.from({ length: side * side }, (_, i) =>
    piece(
      kinds[i % kinds.length],
      i + 1,
      ((i % side) - (side - 1) / 2) * 7,
      (Math.floor(i / side) - (side - 1) / 2) * 7,
    ),
  )
/** The real board, once for all the tests that need it. */
const gap = laurelgap()
const land = new Field(gap, new RailGraph(gap.network))
const grown = planting(land, gap.pieces)

test('the same pieces always grow the same wood, and no two trees in it are alike', () => {
  const pieces = wood(5, ['maple'])
  const plants = planting(ground, pieces)
  assert.deepEqual(plants, planting(ground, structuredClone(pieces)))
  const trees = plants.slice(0, pieces.length)
  for (const trait of ['yaw', 'radius', 'height'] as const)
    assert.equal(new Set(trees.map((tree) => tree[trait])).size, trees.length, trait)
  assert.equal(new Set(trees.map((tree) => tree.hue[0].getHex())).size, trees.length)
  // Both maples of the region, scarlet and orange, and leaves that run behind on each.
  for (const { hue } of trees)
    assert.ok(hue[0].r > hue[0].g && hue[1].g / hue[1].r > hue[0].g / hue[0].r)
})

test('a tree among others grows tall and bare below, one at an edge keeps branches on its open side', () => {
  const plants = planting(ground, wood(7, ['oak']))
  const at = (x: number, z: number) => plants[(z + 3) * 7 + x + 3]
  assert.equal(at(0, 0).model, 'oak1')
  assert.ok(at(0, 0).crowd > 0.9)
  for (const [x, z] of [
    [3, 0],
    [-3, 0],
    [0, 3],
    [0, -3],
  ]) {
    const tree = at(x, z)
    assert.equal(tree.model, 'oak2')
    assert.ok(tree.crowd < at(0, 0).crowd)
    // The model's low branches point along +X before it turns.
    const out = Math.cos(tree.yaw) * Math.sign(x) - Math.sin(tree.yaw) * Math.sign(z)
    assert.ok(out > 0.6, `the oak at ${x}, ${z} leans the wrong way`)
  }
  const alone = planting(ground, [piece('oak', 1)])
  assert.deepEqual([alone.length, alone[0].model, alone[0].crowd], [1, 'oak2', 0])
})

test('an isolated crown keeps its turn and an edge crown spreads into the available light', () => {
  const tree = piece('poplar', 7)
  const [alone] = planting(ground, [tree])
  const rotated = (angle: number) => ({ ...tree, yaw: angle - alone.yaw })
  const turn = Math.PI / 2
  assert.ok(Math.abs(planting(ground, [rotated(turn)])[0].yaw - turn) < 1e-6)

  // Two neighbours north and south leave a half circle of sky on each side.
  const row = [piece('oak', 1, 0, -8), piece('oak', 2, 0, 8)]
  const left = planting(ground, [rotated(-turn), ...row])[0]
  const right = planting(ground, [rotated(turn), ...row])[0]
  assert.equal(left.model, 'poplar2')
  assert.equal(right.model, 'poplar2')
  assert.ok(right.yaw - left.yaw > 1)
  for (const tree of [left, right]) assert.ok(Math.abs(Math.cos(tree.yaw)) >= 0.7)
})

test('young trees fill the gaps of a wood and leave open ground alone', () => {
  const pieces = wood(9)
  const plants = planting(ground, pieces)
  const young = plants.slice(pieces.length)
  assert.ok(young.length > pieces.length * 0.4, `${young.length} young trees`)
  assert.ok(young.some((plant) => plant.model === SAPLING))
  // Round the wood, saplings and shrubs close it down to the ground, lower than the trees inside.
  const outside = young.filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > 30)
  assert.ok(outside.length > 20, `${outside.length} plants round the wood`)
  assert.ok(outside.some(({ species }) => species === 'laurel' || species === 'rhododendron'))
  for (const { x, z, height } of young) assert.ok(height < (outside.length && 12), `${x}, ${z}`)
  for (const { x, z, height } of outside) {
    assert.ok(Math.max(Math.abs(x), Math.abs(z)) < 38, 'a sapling stands away from the wood')
    assert.ok(height < 6.6)
  }
  // Trees scattered over a meadow are no wood.
  const apart = pieces.map((p) => ({ ...p, x: p.x * 2.4, z: p.z * 2.4 }))
  assert.equal(planting(ground, apart).length, pieces.length)
})

test('a small clearing grows over, and so does the strip between a wood and a building', () => {
  // Nine trees have gone from the middle of a wood. Shrubs and young trees come up instead.
  const gone = wood(9).filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) > 8)
  const inside = planting(ground, gone)
    .slice(gone.length)
    .filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 8)
  assert.ok(inside.length > 6, `${inside.length} plants`)
  assert.ok(inside.some(({ height }) => height > 6.6))

  const edge = wood(7).filter(({ z }) => z < -12)
  const behind = (pieces: Placement[]) =>
    planting(new Field({ ...board, pieces }, graph), edge)
      .slice(edge.length)
      .filter(({ x, z }) => Math.abs(x) < 9 && z > -10 && z < 0).length
  const house = piece('camphouse', 1, 0, 6)
  assert.ok(behind([house]) > behind([]) + 2, `${behind([house])} plants behind the house`)
})

test('a wood that reaches the rim of the table does not thin out there', () => {
  const { width } = board
  const rows = wood(9, ['pine']).map((p) => ({ ...p, x: p.x + width / 2 - 42 }))
  const inland = wood(9, ['pine'])
  const strip = (plants: ReturnType<typeof planting>, from: number) =>
    plants.slice(81).filter(({ x, height }) => x > from && x < from + 9 && height > 6.6).length
  // The last trees stand fourteen metres from the rim in one wood, and far inland in the other.
  assert.ok(strip(planting(ground, rows), width / 2 - 14) > 0)
  assert.equal(strip(planting(ground, inland), 30), 0)
})

test('no crown on Laurel Gap reaches a train, and no young tree stands on a road, a site or in the river', () => {
  const pieces = gap.pieces.filter((p) =>
    ['oak', 'maple', 'poplar', 'pine', 'birch'].includes(p.kind),
  )
  assert.ok(grown.length > pieces.length * 1.5)
  for (const plant of grown) {
    const rail = land.at(plant.x, plant.z, land.rail)
    if (plant.height > 3)
      assert.ok(rail - plant.radius * SPREAD > 2.2, `${plant.model} at ${plant.x}, ${plant.z}`)
  }
  const placed = gap.pieces.filter((p) => pieces.includes(p) || p.kind === 'laurel').length
  for (const { x, y, z } of grown.slice(placed)) {
    assert.ok(y >= 1)
    for (const map of [land.lane, land.site, land.portal]) assert.ok(land.at(x, z, map) < 0.05)
  }
})

test('trees off Appalachian land stay green, without hemlock or undergrowth', () => {
  const layout: Layout = { ...board, land: 'plain' }
  const plain = new Field(layout, graph)
  const pieces = wood(6)
  const plants = planting(plain, pieces)
  // Pines and birches there belong to the Alpine forest.
  assert.equal(plants.length, pieces.filter((p) => !['pine', 'birch'].includes(p.kind)).length)
  for (const { hue, model } of plants) {
    assert.doesNotMatch(model, /hemlock/)
    assert.ok(hue[0].g > hue[0].r * 0.9, `${model} turned on alpine land`)
  }
  assert.deepEqual(planting(plain, [piece('pine', 1), piece('birch', 2)]), [])
})

test('laurel follows the grade, and a ledge looks out of its bank with the hill closed over its back', () => {
  const field = new Field(board, graph)
  for (const [gx, gz] of [
    [0.9, 0],
    [-0.9, 0.2],
    [0, 1.1],
    [0.3, -0.4],
  ]) {
    field.each(0, 0, 9, (i, dx, dz) => {
      field.heights[i] = 5 + gx * dx + gz * dz
    })
    const [laurel] = planting(field, [piece('laurel', 2)])
    // On rock steps it stands up all the same.
    const lies = Math.min(1, 0.65 / Math.hypot(gx, gz))
    assert.ok(Math.hypot(laurel.grade[0] - gx * lies, laurel.grade[1] - gz * lies) < 0.02)
    for (const seed of [1, 2, 3, 4]) {
      const [ledge] = rocks(field, [piece('outcrop', seed)])
      const steep = Math.hypot(gx, gz)
      const face = [Math.sin(ledge.yaw), Math.cos(ledge.yaw)]
      assert.ok(-(face[0] * gx + face[1] * gz) / steep > 0.85, 'the ledge turns its back')
      const top = ledge.y + 2.3 * ledge.scale[1]
      const behind = field.at(-face[0] * 1.35 * ledge.scale[2], -face[1] * 1.35 * ledge.scale[2])
      assert.ok(top - behind < 1.35, `a ledge stands ${top - behind} m out of the hill behind it`)
      // Its foot is buried on the downhill side.
      const before = field.at(face[0] * 1.5 * ledge.scale[2], face[1] * 1.5 * ledge.scale[2])
      assert.ok(ledge.y - 2.45 * ledge.scale[1] < before && top > before + 0.9)
    }
    const [heap] = rocks(field, [piece('coalpile', 1)])
    assert.deepEqual([heap.y, heap.yaw], [field.at(0, 0), 0])
  }
  const layout = structuredClone(board)
  placePiece(layout, ground, graph, { kind: 'camphouse', x: 0, z: 0 })
  assert.equal(placePiece(layout, ground, graph, { kind: 'coalpile', x: 0, z: 0 }).lift, 0)
})

const count = (mesh: Mesh) =>
  mesh instanceof InstancedMesh
    ? mesh.count
    : ((mesh.geometry as InstancedBufferGeometry).instanceCount ?? 1)
/** Models of a level share their buffers, and each mesh draws its part of them. */
const triangles = ({ geometry }: Mesh) =>
  Math.min(geometry.index?.count ?? 0, geometry.drawRange.count) / 3
const drawn = (mesh: Mesh) => triangles(mesh) * count(mesh)
const shown = (woods: ReturnType<typeof woodland>) =>
  woods.root.children.filter((o): o is Mesh => o instanceof Mesh && o.visible && count(o) > 0)
/** Look at the woods from a place, as one picture of the game does. */
function look(woods: ReturnType<typeof woodland>, eye: number[], at: number[], row?: Allowance) {
  if (row) woods.allow(row)
  const camera = new PerspectiveCamera(40, 1.6, 0.2, 1550)
  camera.position.fromArray(eye)
  camera.lookAt(new Vector3().fromArray(at))
  camera.updateMatrixWorld()
  woods.root.update(camera)
  return shown(woods)
}
/** The board's own rock, which the ledges borrow their grain from. */
const grain = { rock: new Texture(), 'rock-n': new Texture() }
const settle = () => new Promise((resolve) => setTimeout(resolve, 20))
const total = (meshes: Mesh[], pattern: RegExp) =>
  meshes.filter((m) => pattern.test(m.name)).reduce((n, m) => n + count(m), 0)

async function kit(): Promise<Kit> {
  const { loader } = woodsLoader()
  const found = await fetchKit(loader).base
  readDetail(found, (await loader.loadAsync('./woodland/woodland-detail.glb')).scene)
  return found
}

/** One model on a shelf: its triangles, its corners in metres and what they carry. */
function model({ mesh, cuts }: Shelf, name: string) {
  const cut = cuts.get(name)
  assert.ok(cut && mesh.index, name)
  const corners = [...new Set(mesh.index.array.slice(cut.start, cut.start + cut.count))]
  const read = (field: string, k: number) => {
    const attribute = mesh.getAttribute(field)
    return corners.map((i) => attribute.getComponent(i, k))
  }
  const box = [0, 1, 2].map((k) => {
    const all = read('position', k)
    return { min: Math.min(...all), max: Math.max(...all) }
  })
  return { triangles: cut.count / 3, corners: corners.length, box, read }
}

test('every plant ships whole at each level, rooted in the ground and inside its triangle budget', async () => {
  const { views, middle, pictures, detail, stone } = await kit()
  assert.ok(detail)
  const wanted = [...new Set(grown.map((plant) => plant.model))].sort()
  for (const kept of [views, middle.cuts, detail.leaves.cuts, detail.wood.cuts])
    assert.deepEqual([...kept.keys()].sort(), wanted)
  for (const { mesh } of [middle, detail.leaves, detail.wood, stone.near, stone.far])
    for (const { array } of Object.values(mesh.attributes) as { array: Float32Array }[])
      assert.ok(array.every(Number.isFinite))
  for (const [name, { box }] of views) {
    const leaves = model(detail.leaves, name)
    const trunk = model(detail.wood, name)
    const near = leaves.triangles + trunk.triangles
    const shrub = /^(laurel|rhododendron|sapling)/.test(name)
    assert.ok(near <= (shrub ? 1100 : 6400), `${name} has ${near} triangles close by`)
    assert.ok(model(middle, name).triangles <= (shrub ? 150 : 960), name)
    assert.ok(trunk.box[1].min < -0.1, `${name} does not reach into the ground`)
    // Cards of leaves lie folded into their middle. This is how far the largest one opens.
    const reach = [...leaves.read('corner', 0), ...leaves.read('corner', 1)]
    const open = Math.max(...reach.map((share) => Math.abs(share - 0.5) * 5))
    assert.ok(open > 0.2 && open < 1, `${name} has sprays ${open} m wide`)
    const [x, y, z] = leaves.box
    assert.ok(y.max + open > box.x + box.z * 0.9, name)
    // The far picture holds the whole tree.
    assert.ok(Math.max(-x.min, x.max, -z.min, z.max) < box.y * 1.12, name)
    const lights = new Set(leaves.read('tone', 3).map((light) => Math.round(light * 16)))
    assert.ok(lights.size >= 3, `${name} is lit alike all over`)
  }
  assert.equal(stone.near.cuts.size, 4)
  for (const name of stone.near.cuts.keys()) {
    assert.ok(model(stone.near, name).triangles <= 1900, name)
    assert.ok(model(stone.far, name).triangles <= 400, name)
    if (name.startsWith('outcrop')) {
      for (const shelf of [stone.near, stone.far]) {
        const { read } = model(shelf, name)
        const zs = read('position', 2)
        assert.ok(
          read('position', 0).every((x, i) => Math.hypot(x, zs[i]) <= LEDGE_RADIUS),
          name,
        )
      }
    }
  }
  // Three sheets dress it all, and no picture on them runs over its edge or into another.
  for (const { map, places } of [pictures, stone.sheet, detail.sheet]) {
    const { width, height } = map.image as { width: number; height: number }
    assert.ok(width <= 4096 && height <= 4096)
    assert.ok(width % 4 === 0 && height % 4 === 0, 'block compression needs whole blocks')
    const rects = Object.values(places)
    for (const [i, [x, y, w, h]] of rects.entries()) {
      assert.ok(x >= 0 && y >= 0 && x + w <= 1 && y + h <= 1)
      for (const [a, b, c, d] of rects.slice(i + 1))
        assert.ok(x + w <= a || a + c <= x || y + h <= b || b + d <= y)
    }
  }
  for (const kind of ['oak', 'maple', 'poplar', 'laurel', 'outcrop', 'coalpile'] as const)
    assert.equal(PIECE_COST[kind] ?? 0, 0)
})

test('the coal heap has an off-centre crest and loose coal inside the yard footprint', async () => {
  const { stone } = await kit()
  const { half, height } = SCENERY.coalpile
  for (const level of [stone.near, stone.far]) {
    const { read, box } = model(level, 'coalpile1')
    const [x, y, z] = [0, 1, 2].map((k) => read('position', k))
    // Even at the largest seed variation, nothing projects past the placement bounds.
    assert.ok(x.every((n) => Math.abs(n) <= half[0]))
    assert.ok(z.every((n) => Math.abs(n) <= half[1]))
    assert.ok(box[1].max <= height && box[1].min < 0)
    const top = y.indexOf(box[1].max)
    assert.ok(Math.hypot(x[top], z[top]) > 0.25, 'the crest is centred')
    const chips = new Set<number>()
    for (const [i, h] of y.entries()) {
      if (h > 0.035 && h < 0.2 && Math.hypot(x[i] / half[0], z[i] / half[1]) > 0.8)
        chips.add(Math.floor(Math.atan2(x[i], z[i]) * 4))
    }
    assert.ok(chips.size >= 6, 'loose chunks spread round the foot')
  }
})

test('planted trees fit the extents the editor registers', () => {
  for (const kind of ['oak', 'maple', 'poplar', 'laurel'] as const) {
    const { half, height } = SCENERY[kind]
    for (let seed = 1; seed < 12; seed++) {
      const [plant] = planting(ground, [piece(kind, seed)])
      assert.ok(plant.radius <= half[0] + 1e-6 && plant.radius > half[0] * 0.85, kind)
      assert.ok(plant.height <= height + 1e-6 && plant.height > height * 0.85, kind)
    }
  }
})

test('the modelled ledges and low branches fit beside the rails after placement', async () => {
  const layout: Layout = {
    ...board,
    pieces: [],
    network: {
      nodes: [
        { id: 'a', x: -80, y: 5.51, z: 0 },
        { id: 'b', x: 80, y: 5.51, z: 0 },
      ],
      tracks: [{ id: 'line', a: 'a', b: 'b', structure: 'ground' }],
      switches: {},
    },
  }
  const track = new RailGraph(layout.network)
  const field = new Field(layout, track)
  const { stone, detail, views } = await kit()
  assert.ok(detail)
  // Measure the actual vertices, including the back of each model and its buried foot.
  function check(shelf: Shelf, name: string, yaw: number, z: number, sx: number, sz: number) {
    const shape = model(shelf, name)
    const zs = shape.read('position', 2)
    const nearest = Math.min(
      ...shape
        .read('position', 0)
        .map((x, i) => z + zs[i] * sz * Math.cos(yaw) - x * sx * Math.sin(yaw)),
    )
    assert.ok(nearest >= 2.6, `${name} at ${z} reaches ${nearest} m from the line`)
  }
  for (const [z, scale] of [
    [3.9, 2],
    [4.1, 1],
    [6.85, 3],
    [8.2, 4],
  ]) {
    for (const seed of [7, 12, 17]) {
      const ledge = placePiece(layout, field, track, {
        kind: 'outcrop',
        x: 0,
        z,
        scale,
        yaw: 0,
        seed,
      })
      for (const yaw of [0, 0.75, Math.PI / 2]) {
        const [rock] = rocks(field, [{ ...ledge, yaw }])
        assert.ok(rock.scale.every((s) => s > 0))
        for (const shelf of [stone.near, stone.far])
          check(shelf, rock.model, rock.yaw, z, rock.scale[0], rock.scale[2])
      }
    }
  }
  for (const [kind, z, seed] of [
    ['poplar', 3.1, 9],
    ['oak', 3.3, 4],
    ['maple', 3.2, 9],
    ['pine', 3.04, 3],
    ['laurel', 3.2, 25],
  ] as const) {
    const p = placePiece(layout, field, track, {
      kind,
      x: 0,
      z,
      seed,
      scale: kind === 'laurel' ? 1 : 0.25,
    })
    const [tree] = planting(field, [p])
    const view = views.get(tree.model)
    assert.ok(view && tree.radius > 0)
    const width = (tree.radius * SPREAD) / view.box.y
    check(detail.wood, tree.model, tree.yaw, z, width, width)
  }
})

test('trees near the camera are drawn whole, further ones with boughs, and the rest as pictures', async () => {
  const { loader, asked } = woodsLoader()
  const pieces = wood(9)
  const woods = woodland(ground, pieces, loader, grain)
  await woods.ready
  const stock = woods.plants.length
  const eye = [0, 8, 44]
  // The first picture shows what the base file has, and only then asks for the rest.
  const first = look(woods, eye, [0, 8, 0], ALLOWANCES.studio)
  assert.equal(total(first, /-near$/), 0)
  assert.ok(total(first, /-middle$/) > 20)
  await settle()
  assert.deepEqual(asked, ['woodland.glb', 'woodland-detail.glb'])
  const close = look(woods, eye, [0, 8, 0], ALLOWANCES.studio)
  assert.ok(total(close, /[12]-near$/) > 10)
  assert.equal(total(close, /[12]-near$/), total(close, /-wood-near$/))
  // Each plant is drawn once, and its picture casts its shadow whatever draws it.
  const solid = total(close, /[12]-near$/) + total(close, /-middle$/)
  assert.equal(solid + total(close, /^woods-far$/), stock)
  assert.equal(total(close, /^woods-shade/), stock)
  assert.ok(total(close, /^woods-shade-round$/) > 40)
  for (const mesh of close) {
    assert.equal(mesh.castShadow, /^woods-shade/.test(mesh.name), mesh.name)
    assert.ok(mesh.renderOrder < 0, `${mesh.name} is drawn after the ground it hides`)
  }
  const distant = look(woods, [0, 60, 900], [0, 8, 0], ALLOWANCES.studio)
  assert.deepEqual(distant.map((m) => m.name).sort(), ['woods-far', 'woods-shade-flat'])
  // Economy and phones never draw or fetch the near level.
  const phone = woodsLoader()
  const light = woodland(ground, pieces, phone.loader, grain)
  await light.ready
  for (let i = 0; i < 3; i++) {
    const meshes = look(light, [i * 9, 8, 44], [0, 8, 0], ALLOWANCES.phone)
    assert.equal(total(meshes, /-near$/), 0)
    await settle()
  }
  assert.deepEqual(phone.asked, ['woodland.glb'])
})

test('stone alone needs no tree detail, even in Studio', async () => {
  const { loader, asked } = woodsLoader()
  const woods = woodland(ground, [piece('outcrop', 7), piece('coalpile', 3)], loader, grain)
  await woods.ready
  const meshes = look(woods, [0, 8, 10], [0, 5, 0], ALLOWANCES.studio)
  assert.equal(total(meshes, /-near$/), 2)
  assert.deepEqual(asked, ['woodland.glb'])
  assert.ok(woods.whole())
})

test('missing detail backs off, stops and recovers without losing the boughs', async (t) => {
  let time = 100
  t.mock.method(performance, 'now', () => time)
  const { loader } = woodsLoader()
  const load = loader.loadAsync.bind(loader)
  let attempts = 0
  let missing = true
  loader.loadAsync = async (url) => {
    if (url.endsWith('woodland-detail.glb')) {
      attempts++
      if (missing) throw new Error('detail unavailable')
    }
    return load(url)
  }
  const open = () => woodland(ground, [piece('oak', 7)], loader, grain)
  let woods = open()
  await woods.ready
  const draw = () => look(woods, [0, 8, 20], [0, 5, 0], ALLOWANCES.studio)
  for (let i = 0; i < 60; i++) {
    time += 16
    assert.equal(total(draw(), /-middle$/), 1)
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
  assert.equal(attempts, 1)
  for (let i = 0; i < 6; i++) {
    time += 10000
    draw()
    await settle()
  }
  assert.equal(attempts, 3)
  assert.equal(woods.whole(), false)
  woods.dispose()
  woods = open()
  await woods.ready
  draw()
  await settle()
  assert.equal(attempts, 4)
  missing = false
  time += 1000
  draw()
  await settle()
  assert.equal(total(draw(), /oak2-near$/), 1)
  assert.equal(attempts, 5)
  assert.ok(woods.whole())
})

test('only the lamplit film needs leaves to preserve the sky’s starlight channel', async () => {
  const woods = woodland(ground, wood(3), woodsLoader().loader, grain)
  await woods.ready
  look(woods, [0, 8, 20], [0, 8, 0], ALLOWANCES.studio)
  await settle()
  // Detail can arrive at night. Turning the lamps off and on needn't move the camera.
  for (const lamplit of [true, false, true]) {
    woods.allow(ALLOWANCES.studio, lamplit)
    look(woods, [0, 8, 20], [0, 8, 0])
    const levels = new Set<string>()
    for (const mesh of woods.root.children) {
      if (!(mesh instanceof Mesh) || !mesh.material.alphaToCoverage) continue
      const m = mesh.material
      levels.add(m.name)
      assert.equal(m.blending, lamplit ? CustomBlending : NormalBlending)
      // Replace the colour on each covered sample and keep the opaque background alpha.
      assert.deepEqual([m.blendSrc, m.blendDst], [OneFactor, ZeroFactor])
      assert.deepEqual([m.blendSrcAlpha, m.blendDstAlpha], [ZeroFactor, OneFactor])
      assert.ok(mesh.renderOrder < 0)
    }
    assert.deepEqual(levels, new Set(['bark', 'sprays', 'boughs', 'picture']))
  }
})

test('a young tree lets go of its boughs as soon as its picture is sharp, a shrub twice as far out', async () => {
  const { views, pictures } = await kit()
  const sheet = pictures.map.image as { width: number; height: number }
  /** How far off a plant alone on the board loses its boughs, and how sharp its picture is there. */
  async function border(kind: Kind, scale: number) {
    const pieces = [{ ...piece(kind, 3), scale }]
    const woods = woodland(ground, pieces, woodsLoader().loader, grain)
    await woods.ready
    const [{ model, x, y, z, height, radius }] = woods.plants
    assert.equal(woods.plants.length, 1)
    const middle = y + height / 2
    let near = 10
    let far = 900
    while (far - near > 0.5) {
      const away = (near + far) / 2
      // A camera that jumps finds the level at once. One that creeps lets a tree keep it longer.
      look(woods, [x, middle + 4000, z], [x, middle, z + 1])
      const meshes = look(woods, [x, middle, z + away], [x, middle, z], ALLOWANCES.laptop)
      if (total(meshes, /-middle$/)) near = away
      else far = away
    }
    const { frame } = views.get(model) as View
    const across = (frame.z * sheet.width) / 8 / (2 * radius)
    const up = (frame.w * sheet.height) / 8 / height
    return { near, sharp: Math.min(across, up) * near }
  }
  const poplar = await border('poplar', 1)
  const maple = await border('maple', 0.5)
  const hemlock = await border('pine', 0.5)
  const shrub = await border('laurel', 1)
  // The tallest keep them as far as the setting says and no further.
  assert.ok(Math.abs(poplar.near - WOODS.laptop.middle) < 1)
  assert.ok(maple.near < poplar.near * 0.8 && hemlock.near < poplar.near * 0.8)
  // Pixels of the picture for each metre at the same distance: one measure for every kind.
  assert.ok(Math.abs(hemlock.sharp / maple.sharp - 1) < 0.02)
  // Few boughs cost little, so a shrub keeps them twice as far.
  assert.ok(Math.abs(shrub.sharp / maple.sharp - 2) < 0.04)
})

test('the woods of Laurel Gap keep to their share of the frame at every setting', async () => {
  const { loader } = woodsLoader()
  const woods = woodland(land, gap.pieces, loader, grain)
  await woods.ready
  look(woods, [0, 90, 200], [0, 20, 0], ALLOWANCES.studio)
  await settle()
  for (const row of Object.values(ALLOWANCES)) {
    const share = woodsFor(row)
    for (const [eye, at] of [
      [
        [205, 118, 235],
        [20, 24, 0],
      ],
      [
        [41, 66, -84],
        [41, 26, -172],
      ],
      [
        [-150, 22, -20],
        [-190, 24, -60],
      ],
      [
        [190, 70, 90],
        [225, 40, 40],
      ],
      [
        [0, 48, 40],
        [240, 46, -40],
      ],
    ]) {
      const meshes = look(woods, eye, at, row)
      const trees = meshes.filter((m) => !/^(outcrop|coalpile|woods-shade)/.test(m.name))
      const spent = trees.reduce((n, m) => n + drawn(m), 0)
      assert.ok(spent <= share.triangles, `${spent} triangles from ${eye}`)
      // The pictures are the only shadow casters, so a shadow pass costs two triangles a plant.
      const shadows = meshes.filter((m) => m.castShadow).reduce((n, m) => n + drawn(m), 0)
      assert.ok(shadows < 60000, `${shadows} triangles in the shadow pass`)
      assert.ok(meshes.length <= 44)
    }
  }
  assert.ok(WOODS.phone.triangles * 2 < ALLOWANCES.phone.triangles)
  assert.ok(WOODS.studio.triangles <= ALLOWANCES.studio.triangles / 2)
})

test('a dense custom forest fits on a phone without dropping any placed trees', async () => {
  const layout = parseLayout(
    JSON.stringify({
      ...board,
      width: 960,
      depth: 960,
      strokes: [],
      pieces: wood(120).map((p) => ({
        ...p,
        x: (p.x * 8) / 7,
        z: (p.z * 8) / 7,
        // Small trees leave the most room for young growth.
        scale: 0.5,
      })),
    }),
    true,
  )
  const field = new Field(layout, new RailGraph(layout.network))
  const woods = woodland(field, layout.pieces, woodsLoader().loader, grain)
  await woods.ready
  assert.ok(woods.plants.length * 2 > WOODS.phone.triangles)
  for (const row of [ALLOWANCES.phone, ALLOWANCES.laptop, ALLOWANCES.phone]) {
    // From above, every plant uses its square. The loader records placed trees first.
    const meshes = look(woods, [0, 900, 10], [0, 0, 0], row)
    const far = meshes.find((m) => m.name === 'woods-far') as Mesh
    const ids = far.geometry.getAttribute('listed')
    const drawnTrees = new Set(Array.from({ length: count(far) }, (_, i) => ids.getX(i)))
    assert.ok(layout.pieces.every((_, i) => drawnTrees.has(i)))
    assert.ok(drawnTrees.size > layout.pieces.length)
    if (row === ALLOWANCES.laptop) assert.equal(drawnTrees.size, woods.plants.length)
    assert.equal(total(meshes, /^woods-shade/), drawnTrees.size)
    for (const view of [meshes, look(woods, [-2, 25, 0], [0, 6, -32], row)]) {
      const cost = view.filter((m) => !m.castShadow).reduce((n, m) => n + drawn(m), 0)
      assert.ok(cost <= woodsFor(row).triangles, `${cost} triangles on the dense board`)
    }
  }
})

test('both sides of a foliage transition fit the budget throughout a moving shot', async (t) => {
  const woods = woodland(land, gap.pieces, woodsLoader().loader, grain)
  await woods.ready
  look(woods, [0, 90, 200], [0, 20, 0], ALLOWANCES.studio)
  await settle()
  let time = 1000
  t.mock.method(performance, 'now', () => time)
  for (const row of [ALLOWANCES.phone, ALLOWANCES.laptop, ALLOWANCES.studio]) {
    const laptop = row !== ALLOWANCES.phone
    const camera = new PerspectiveCamera(laptop ? 46 : 34, laptop ? 1.93 : 390 / 844, 0.2, 1550)
    const x = laptop ? -206 : -37.9
    const y = laptop ? land.at(x, -30) + 2.2 : 34
    const target = laptop ? [-160, land.at(-160, -44) + 8, -44] : [-150, 34, 150]
    woods.allow(row)
    let overlap = false
    for (let frame = 0; frame <= 130; frame++) {
      time += 1000 / 60
      const travel = Math.min(frame, 80) * 0.2
      camera.position.set(x + travel, y, laptop ? -30 : 150)
      camera.lookAt(target[0] + travel, target[1], target[2])
      camera.updateMatrixWorld()
      woods.root.update(camera)
      const plants = shown(woods).filter((m) => !/^(outcrop|coalpile|woods-shade)/.test(m.name))
      const spent = plants.reduce((sum, m) => sum + drawn(m), 0)
      assert.ok(spent <= woodsFor(row).triangles, `frame ${frame} draws ${spent} triangles`)
      const instances = total(plants, /^(?!.*-wood-near)/)
      assert.ok(instances >= woods.plants.length)
      if (instances > woods.plants.length) overlap = true
      if (frame === 130) assert.equal(instances, woods.plants.length)
    }
    assert.ok(overlap, 'the trees must still cross-fade')
  }
})

test('a tree changes its level in view within a third of a second, and at once when the camera jumps', async () => {
  const { loader } = woodsLoader()
  const woods = woodland(ground, wood(9), loader, grain)
  await woods.ready
  /** The share of its pixels that each plant is drawn with, once for every level that draws it. */
  const shares = () =>
    shown(woods)
      .filter((m) => /-(near|middle|far)$/.test(m.name) && !/wood-near$/.test(m.name))
      .flatMap((m) => {
        const { geometry } = m
        const [data, k] = geometry.hasAttribute('listed') ? ['listed', 1] : ['hueB', 3]
        const from = geometry.getAttribute(data)
        return Array.from({ length: count(m) }, (_, i) => from.getComponent(i, k))
      })
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  await settle()
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  assert.ok(shares().every((share) => share === 1))
  look(woods, [0, 8, 53], [0, 8, 0], ALLOWANCES.studio)
  const crossing = shares().filter((share) => share !== 1)
  assert.ok(crossing.length > 0)
  // What one level lets go of, the next one draws.
  assert.ok(Math.abs(crossing.reduce((sum, share) => sum + share, 0)) < 1e-6)
  for (let i = 0; i < 6; i++) {
    await new Promise((resolve) => setTimeout(resolve, 80))
    look(woods, [0, 8, 53], [0, 8, 0], ALLOWANCES.studio)
  }
  assert.ok(shares().every((share) => share === 1))
  look(woods, [0, 8, 90], [0, 8, 0], ALLOWANCES.studio)
  assert.ok(shares().every((share) => share === 1))
})

test('pictures are drawn from the camera outwards, so that near crowns can hide far ones', async () => {
  const { loader } = woodsLoader()
  const woods = woodland(land, gap.pieces, loader, grain)
  await woods.ready
  for (const eye of [
    [205, 118, 235],
    [-150, 60, -190],
  ]) {
    const meshes = look(woods, eye, [0, 20, 0], ALLOWANCES.phone)
    const list = meshes.find((m) => m.name === 'woods-far') as Mesh
    const { array } = list.geometry.getAttribute('listed')
    const found = Array.from({ length: count(list) }, (_, i) => array[i * 2])
    assert.equal(new Set(found).size, found.length)
    assert.equal(found.length + total(meshes, /-middle$/), woods.plants.length)
    let last = 0
    for (const i of found) {
      const { x, y, z, height } = woods.plants[i]
      const d = Math.hypot(x - eye[0], y + height / 2 - eye[1], z - eye[2])
      assert.ok(d > last - 1, `plant ${i} comes ${last - d} m late`)
      last = Math.max(last, d)
    }
  }
})

test('shadows are drawn from the sun outwards at every hour, without dropping a plant', async () => {
  const { loader } = woodsLoader()
  const woods = woodland(land, gap.pieces, loader, grain)
  await woods.ready
  const eye = [205, 118, 235]
  look(woods, eye, [0, 20, 0], ALLOWANCES.laptop)
  const sun = new OrthographicCamera()
  for (const way of [
    [0.89, 0.17, 0.41],
    [0.89, 0.9, 0.41],
  ]) {
    sun.position.set(way[0], way[1], way[2]).normalize()
    sun.lookAt(0, 0, 0)
    sun.updateMatrixWorld()
    const { x: a, y: b, z: c } = sun.position
    const flat = woods.root.children.find((m) => m.name === 'woods-shade-flat') as Mesh
    // The shadow map asks before each draw. The next choice follows the light it saw.
    const nothing = undefined as never
    flat.onBeforeShadow(nothing, flat as never, sun, sun, flat.geometry, nothing, nothing)
    eye[0] += 1
    const meshes = look(woods, eye, [0, 20, 0], ALLOWANCES.laptop)
    const found: number[] = []
    for (const mesh of meshes.filter((m) => /^woods-shade/.test(m.name))) {
      const { array } = mesh.geometry.getAttribute('listed')
      let last = -Infinity
      for (let k = 0; k < count(mesh); k++) {
        const i = array[k * 2]
        const { x, y, z, height } = woods.plants[i]
        const d = -(x * a + (y + height / 2) * b + z * c)
        assert.ok(d > last - 1.001, `plant ${i} comes ${last - d} m late`)
        last = Math.max(last, d)
        found.push(i)
      }
    }
    assert.equal(new Set(found).size, woods.plants.length)
    assert.equal(found.length, woods.plants.length)
  }
})

test("the river's mirror and a camera at rest leave the levels of the picture alone", async () => {
  const { loader } = woodsLoader()
  const woods = woodland(ground, wood(9), loader, grain)
  await woods.ready
  const names = () => shown(woods).map((m) => `${m.name} ${count(m)}`)
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  await settle()
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  const before = names()
  // A mirror looks up from below the water through a lens cut off at its surface.
  const mirror = new PerspectiveCamera(40, 1.6, 0.2, 1550)
  mirror.position.set(0, -400, 44)
  mirror.updateMatrixWorld()
  mirror.projectionMatrix.elements[2] = 0.3
  mirror.projectionMatrix.elements[6] = -0.4
  woods.root.update(mirror)
  assert.deepEqual(names(), before)
})

test('all the woods share three maps and a few buffers, however many plants there are', async () => {
  const { loader } = woodsLoader()
  const woods = woodland(land, gap.pieces, loader, grain)
  await woods.ready
  for (let i = 0; i < 2; i++) {
    look(woods, [190, 70, 90], [225, 40, 40], ALLOWANCES.studio)
    await settle()
  }
  const buffers = new Set<unknown>()
  const maps = new Set<unknown>()
  for (const mesh of woods.root.children as (InstancedMesh | Mesh)[]) {
    if (mesh.name === 'woods-crowns') continue
    const { attributes, index } = mesh.geometry
    for (const attribute of [...Object.values(attributes), index])
      buffers.add(attribute && 'data' in attribute ? attribute.data : attribute)
    if (mesh instanceof InstancedMesh) buffers.add(mesh.instanceMatrix)
    maps.add((mesh.material as unknown as { map: Texture }).map)
  }
  assert.ok(woods.root.children.length > 40)
  // The plan counts every one of them against the whole table (5.2).
  assert.equal(maps.size, 3)
  assert.ok(buffers.size <= 52, `${buffers.size} buffers`)
})

test('shared woodland programs have matching sources with distinct material uniforms', async () => {
  const woods = woodland(ground, wood(5), woodsLoader().loader, grain)
  await woods.ready
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  await settle()
  look(woods, [0, 8, 44], [0, 8, 0], ALLOWANCES.studio)
  const paints = new Map<string, Material>()
  for (const mesh of woods.root.children) {
    if (!(mesh instanceof Mesh)) continue
    for (const mat of [mesh.material, mesh.customDepthMaterial]) if (mat) paints.set(mat.name, mat)
  }
  const compile = (name: string) => {
    const mat = paints.get(name)
    assert.ok(mat, name)
    const { vertexShader, fragmentShader } = ShaderLib.lambert
    const shader = {
      vertexShader,
      fragmentShader,
      uniforms: {},
    } as WebGLProgramParametersWithUniforms
    mat.onBeforeCompile(shader, undefined as never)
    const source = [mat.customProgramCacheKey(), shader.vertexShader, shader.fragmentShader]
    assert.doesNotMatch(source.join('\n'), /undefined|#pragma chunk/)
    return { source, uniforms: shader.uniforms }
  }
  const bark = compile('bark')
  assert.equal(bark.uniforms.woody.value, true)
  for (const name of ['sprays', 'boughs']) {
    const leaves = compile(name)
    assert.deepEqual(leaves.source, bark.source)
    assert.equal(leaves.uniforms.woody.value, false)
  }
  // Both shadows ask for the extension before three.js compiles the one program they share.
  const depth = (name: string) => {
    const mat = paints.get(name)
    assert.ok(mat instanceof RawShaderMaterial, name)
    const asked: string[] = []
    const extensions = { has: (key: string) => asked.push(key) }
    mat.onBeforeCompile(mat as never, { extensions } as unknown as WebGLRenderer)
    assert.deepEqual(asked, ['EXT_conservative_depth'])
    const source = [mat.customProgramCacheKey(), mat.vertexShader, mat.fragmentShader]
    assert.doesNotMatch(source.join('\n'), /undefined|#pragma chunk|#include/)
    return { source, uniforms: mat.uniforms }
  }
  const flat = depth('picture-shade-flat')
  const round = depth('picture-shade-round')
  assert.deepEqual(flat.source, round.source)
  // An extension comes before any code, or WebGL 2 refuses the shader.
  const [, , fragment] = flat.source
  const code = fragment
    .replace(/\/\/.*/g, '')
    .split('\n')
    .filter((line) => line.trim())
  assert.match(code[0], /^#extension GL_EXT_conservative_depth : enable$/)
  assert.match(fragment, /layout\(depth_greater\) out highp float gl_FragDepth;/)
  assert.equal(flat.uniforms.map.value, round.uniforms.map.value)
  assert.equal(flat.uniforms.flatCrown.value, true)
  assert.equal(round.uniforms.flatCrown.value, false)
  const picture = compile('picture')
  assert.deepEqual(picture.source, bark.source)
  assert.equal(picture.uniforms.picture.value, true)
  assert.equal(bark.uniforms.picture.value, false)
  assert.equal(picture.uniforms.woody.value, false)
  assert.equal(picture.uniforms.plants.value, bark.uniforms.plants.value)
  // The renderer also keys a Lambert program on whether the geometry has normals.
  for (const mesh of woods.root.children) {
    if (mesh instanceof Mesh && ['bark', 'sprays', 'boughs', 'picture'].includes(mesh.material.name))
      assert.ok(mesh.geometry.hasAttribute('normal'), mesh.name)
  }
})

test('the ground finds each crown once, and the maps go with the last table that shows them', async () => {
  const { loader } = woodsLoader()
  const pieces = wood(5)
  const a = woodland(ground, pieces, loader, grain)
  const b = woodland(ground, pieces, loader, grain)
  await Promise.all([a.ready, b.ready])
  const census = a.root.getObjectByName('woods-crowns') as InstancedMesh
  assert.ok(census instanceof InstancedMesh && !census.visible)
  assert.equal(census.count, a.plants.length)
  const matrix = new Matrix4()
  const p = new Vector3()
  for (const [i, plant] of a.plants.entries()) {
    census.getMatrixAt(i, matrix)
    p.setFromMatrixPosition(matrix)
    assert.ok(Math.hypot(p.x - plant.x, p.z - plant.z) < 1e-4)
    assert.ok(Math.abs(matrix.getMaxScaleOnAxis() - Math.max(plant.radius, plant.height)) < 1e-3)
  }
  let freed = 0
  const far = (woods: typeof a) => woods.root.getObjectByName('woods-far') as Mesh
  const { map } = far(a).material as unknown as { map: Texture }
  map.addEventListener('dispose', () => freed++)
  far(a).geometry.dispose()
  assert.equal(freed, 0)
  far(b).geometry.dispose()
  assert.equal(freed, 1)
})

/** A small Appalachian board with a shallow river along x, and the ground made for it. */
function brook(pieces: Placement[]) {
  const layout: Layout = {
    ...emptyLayout('Brook'),
    land: 'appalachian',
    gauge: 'standard',
    version: 2,
    width: 120,
    depth: 80,
    pieces,
  }
  for (let x = -55; x <= 55; x += 5)
    layout.strokes.push({ x, z: 0, radius: 12, target: -0.6, delta: 0 })
  const field = new Field(layout, new RailGraph(layout.network))
  const blank = new Proxy({}, { get: () => new Texture() }) as Maps
  const earth = topography(field, blank)
  const table = new Group()
  table.add(earth.group)
  const river = earth.waterMat
  assert.ok(river)
  const mask = () => Buffer.from(river.uniforms.churn.value.image.data as Uint8Array)
  return { field, earth, table, mask }
}

test('the river foams round the ledge that stands in it, wherever the camera is', async () => {
  const { loader } = woodsLoader()
  const { field, earth, table, mask } = brook([piece('outcrop', 7)])
  const quiet = mask()
  const woods = woodland(field, field.layout.pieces, loader, grain)
  await woods.ready
  table.add(woods.root)
  earth.follow()
  const found = mask()
  assert.notDeepEqual(found, quiet, 'the ledge breaks the current')
  // The stone darkens itself where it is wet. A skin would stand in the air above a low one.
  const skin = earth.group.children.find(
    (o): o is Mesh => o instanceof Mesh && (o.material as Material).blending === MultiplyBlending,
  )
  assert.equal(skin?.geometry.getAttribute('position').count, 0)

  // The same ledge alone, cut out of the buffer that all the stones share.
  const [rock] = woods.stones
  const { stone } = await fetchKit(loader).base
  const { mesh, cuts } = stone.near
  const cut = cuts.get(rock.model)
  assert.ok(cut && mesh.index && cut.count < mesh.index.count)
  const alone = new BufferGeometry()
  alone.setAttribute('position', mesh.getAttribute('position'))
  alone.setIndex([...mesh.index.array.slice(cut.start, cut.start + cut.count)])
  const ledge = new Mesh(alone, new MeshBasicMaterial())
  ledge.position.set(rock.x, rock.y, rock.z)
  ledge.rotation.y = rock.yaw
  ledge.scale.set(...rock.scale)
  const plain = brook([piece('outcrop', 7)])
  plain.table.add(ledge)
  plain.earth.follow()
  assert.deepEqual(found, plain.mask(), 'only the model that is drawn')

  const drawn = (level: string) =>
    (woods.root.getObjectByName(`${rock.model}-${level}`) as InstancedMesh).count
  for (const [eye, at, near, far] of [
    [[0, 6, 12], [0, 0, 0], 1, 0],
    [[0, 60, 700], [0, 0, 0], 0, 1],
    [[0, 6, 300], [0, 6, 900], 0, 0],
  ] as const) {
    look(woods, [...eye], [...at], ALLOWANCES.studio)
    assert.deepEqual([drawn('near'), drawn('far')], [near, far])
    earth.look()
    earth.follow()
    assert.deepEqual(mask(), found, `seen from ${eye}`)
  }
})

test('woods that come after the board has opened still lay their litter and break the current', async () => {
  const { loader } = woodsLoader()
  const load = loader.loadAsync
  let arrive = () => {}
  const held = new Promise<void>((done) => {
    arrive = done
  })
  loader.loadAsync = async (url) => {
    await held
    return load(url)
  }
  const { field, earth, table, mask } = brook([piece('outcrop', 7), piece('oak', 3, 20, 28)])
  const duff = earth.surface.geometry.getAttribute('duff')
  const litter = () => Array.from({ length: duff.count }, (_, i) => duff.getX(i))
  const quiet = mask()
  const woods = woodland(field, field.layout.pieces, loader, grain, 0)
  // As the railway joins them.
  woods.mounted.then(earth.look)
  table.add(woods.root)
  await woods.ready
  earth.follow()
  assert.equal(woods.root.children.length, 0)
  assert.ok(litter().every((amount) => amount === 0))
  assert.deepEqual(mask(), quiet)
  const before = earth.painted()

  arrive()
  await woods.mounted
  await settle()
  earth.follow()
  assert.ok(Math.max(...litter()) > 0.3, 'leaves under the oak')
  assert.notDeepEqual(mask(), quiet, 'white water at the ledge')
  assert.equal(earth.painted(), before + 1)
  for (let i = 0; i < 3; i++) {
    look(woods, [i * 9, 8, 44], [0, 0, 0], ALLOWANCES.studio)
    await settle()
    earth.follow()
  }
  assert.equal(earth.painted(), before + 1, 'and nothing is laid again after that')
})
