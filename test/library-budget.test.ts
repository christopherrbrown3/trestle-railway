import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  LOD,
  Mesh,
  type Object3D,
  PerspectiveCamera,
  Raycaster,
  Texture,
} from 'three'
import { Session } from '../src/editor/session.ts'
import {
  assertRenderBudget,
  BRIDGE_COST,
  encodeLayout,
  LayoutError,
  LIMITS,
  PIECE_COST,
  parseLayout,
  RENDER_BUDGET,
  Shelf,
} from '../src/library/index.ts'
import { type Gauge, RailGraph, type Structure, type Track, type Train } from '../src/rail/index.ts'
import type { Parts, Piece } from '../src/view/bridges/kit.ts'
import { roadbed, structures } from '../src/view/engineering.ts'
import type { Maps } from '../src/view/materials.ts'
import { at, v } from '../src/view/parts.ts'
import type { Kit } from '../src/view/scatter.ts'
import { buildRail } from '../src/view/track.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { type Kind, type Layout, objects } from '../src/world/types.ts'
import { kitOf } from './fixtures/kits.ts'

function board(): Layout {
  return { ...emptyLayout('Budget'), width: 1024, depth: 1024 }
}

function place(layout: Layout, kind: Kind, count: number) {
  for (let i = 0; i < count; i++) {
    const n = layout.pieces.length
    layout.pieces.push({
      id: `${kind}-${n}`,
      kind,
      x: (n % 100) * 10 - 495,
      z: Math.floor(n / 100) * 4 - 495,
      yaw: 0,
      scale: 1,
      lift: 0,
      seed: n,
    })
  }
  return layout
}

/** Parallel straight east-west lines of `length` metres, one per structure entry. */
function lines(layout: Layout, structures: Structure[], length = 1000) {
  structures.forEach((structure, i) => {
    const z = i * 20 - 400
    layout.network.nodes.push(
      { id: `w${i}`, x: -length / 2, y: 5, z },
      { id: `e${i}`, x: length / 2, y: 5, z },
    )
    layout.network.tracks.push({ id: `line${i}`, a: `w${i}`, b: `e${i}`, structure })
  })
  return layout
}

function consist(id: string, track: string, wagons: number): Train {
  return {
    id,
    name: id,
    vehicles: ['diesel', ...Array<'boxcar'>(wagons).fill('boxcar')],
    color: '#445566',
    cursor: { track, s: 900, dir: 1 },
    speed: 0,
    throttle: 0,
    direction: 1,
    brake: true,
    lights: true,
  }
}

function overBudget(layout: Layout, pattern: RegExp) {
  for (const action of [() => assertRenderBudget(layout), () => encodeLayout(layout)]) {
    assert.throws(action, (error: unknown) => {
      assert.ok(error instanceof LayoutError, `Expected LayoutError, got ${error}`)
      assert.match(error.message, pattern)
      return true
    })
  }
  assert.throws(() => parseLayout(JSON.stringify(layout)), pattern)
}

test('the shipped scene and a full forest are well inside the budget', () => {
  const planted = lichtensee()
  plantValley(planted, new Field(planted, new RailGraph(planted.network)))
  for (const layout of [lichtensee(), planted, emptyLayout()]) {
    const before = encodeLayout(layout)
    assertRenderBudget(layout)
    assert.equal(encodeLayout(layout), before, 'the check must not edit the layout')
  }
  // Instanced trees, shrubs and boulders only count toward the piece limit.
  const forest = board()
  for (const kind of ['pine', 'larch', 'birch', 'shrub', 'boulder'] as const)
    place(forest, kind, LIMITS.pieces / 5)
  assertRenderBudget(forest)
  assert.equal(parseLayout(encodeLayout(forest)).pieces.length, LIMITS.pieces)
})

test('generated buildings and props are bounded in station equivalents', () => {
  const town = place(board(), 'station', RENDER_BUDGET.buildings)
  assertRenderBudget(town)
  parseLayout(encodeLayout(town))
  overBudget(
    place(town, 'station', 1),
    /layout\.pieces\[80\] brings buildings and props to 81 station equivalents; the limit is 80/,
  )

  // Light props are cheap but not free: a board can hold thousands of fences, not 20,000 stations.
  const fences = Math.floor(RENDER_BUDGET.buildings / (PIECE_COST.fence as number))
  assertRenderBudget(place(board(), 'fence', fences))
  overBudget(place(board(), 'fence', fences + 1), /pieces\[\d+\] brings buildings and props/)
  const village = place(place(place(board(), 'church', 40), 'chalet', 150), 'inn', 20)
  overBudget(village, /pieces\[\d+\] brings buildings .* limit is 80/)
  for (const kind of objects) assert.ok((PIECE_COST[kind] ?? 0) <= 1)
})

test('a board filled under the lighter weights of earlier models still opens, saves and changes', async () => {
  // The most of each kind that fitted while a depot counted 52,192 vertices, a store 18,767, a
  // company house 11,080 and a chapel 24,800, and one more of each.
  for (const [kind, most, now] of [
    ['depot', 82, 80],
    ['store', 230, 188],
    ['camphouse', 389, 425],
    ['chapel', 174, 241],
  ] as const) {
    const full = place({ ...board(), version: 2, land: 'appalachian' }, kind, most)
    const saved = JSON.stringify(full)
    const opened = parseLayout(saved)
    assert.equal(opened.pieces.length, most, kind)
    assert.deepEqual(JSON.parse(encodeLayout(opened)), full, 'it saves as it was')
    const storage = new Map<string, string>()
    const shelf = new Shelf({
      get length() {
        return storage.size
      },
      key: (i) => [...storage.keys()][i] ?? null,
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => void storage.set(key, value),
      removeItem: (key) => void storage.delete(key),
      clear: () => storage.clear(),
    })
    assert.equal(shelf.open(shelf.save(opened)).pieces.length, most)
    // Today's weights decide what may be added.
    assert.equal(Math.floor(RENDER_BUDGET.buildings / (PIECE_COST[kind] as number)), now, kind)
    if (now >= most) continue
    assert.throws(() => parseLayout(JSON.stringify(place(opened, kind, 1))), /the limit is 80/)
    const host = {
      layout: parseLayout(saved),
      apply: async (layout: Layout) => {
        host.layout = layout
      },
    }
    const session = new Session(host)
    await assert.rejects(
      session.edit((draft) => place(draft, 'fence', 1)),
      /the limit is 80/,
    )
    assert.equal(host.layout.pieces.length, most, 'a refused edit changes nothing')
    await session.edit((draft) => {
      draft.pieces[0].yaw = 1
    })
    await session.edit((draft) => draft.pieces.splice(now - 1))
    await session.edit((draft) => place(draft, kind, 1))
    await assert.rejects(
      session.edit((draft) => place(draft, kind, 1)),
      /the limit is 80/,
    )
    assert.equal(host.layout.pieces.length, now)
  }
})

test('20,000 stations are refused at the first piece over budget, before any track is built', () => {
  const hostile = lines(place(board(), 'station', LIMITS.pieces), ['ground'])
  // A broken track would fail later. The budget error proves geometry was never built.
  hostile.network.nodes[1] = { ...hostile.network.nodes[0], id: 'e0' }
  const json = JSON.stringify(hostile)
  const start = performance.now()
  assert.throws(() => parseLayout(json), /pieces\[80\] brings buildings/)
  assert.throws(() => assertRenderBudget(hostile), /pieces\[80\] brings buildings/)
  assert.ok(performance.now() - start < 1000)
})

// Measure the actual structures, including each placed instance. The field
// on a blank board is level at 5 m away from the two approaches.
const maps = {
  rock: new Texture(),
  masonry: new Texture(),
  'masonry-n': new Texture(),
  oak: new Texture(),
  ballast: new Texture(),
  'ballast-n': new Texture(),
} as Maps
function crossing(style?: Track['style'], height = 25, gauge: Gauge = 'standard', curve = false) {
  const layout = emptyLayout()
  layout.gauge = gauge
  const y = 5 + height
  layout.network.nodes = [
    { id: 'a', x: -105, y, z: 0 },
    { id: 'b', x: 105, y: y + (curve ? 4 : 0), z: 0 },
  ]
  const track: Track = { id: 'gap', a: 'a', b: 'b', structure: 'bridge' }
  if (style) track.style = style
  if (curve) {
    track.c1 = { x: -41, y: y + 1, z: 40 }
    track.c2 = { x: 41, y: y + 3, z: 40 }
  }
  layout.network.tracks.push(track)
  const graph = new RailGraph(layout.network)
  const field = new Field(layout, graph)
  const root = structures(field, graph, maps)
  root.updateMatrixWorld()
  return { root, field, graph, guide: roadbed(graph, track) }
}

/** A mesh that only the shadow map draws casts in place of its model, with the same vertices. */
const seen = (o: Object3D): o is Mesh => o instanceof Mesh && o.layers.isEnabled(0)

function vertices(root: Object3D) {
  let total = 0
  root.traverse((o) => {
    if (seen(o))
      total += o.geometry.getAttribute('position').count * (o instanceof InstancedMesh ? o.count : 1)
  })
  return total
}

// The timbers and footings of a trestle are modelled in Blender. The spans only list where they go.
const kits = { trestle: await kitOf('trestle'), abutment: await kitOf('abutment') }
const TIMBER_NEAR = [15, 65]
const partsOf = (root: Object3D) => root.userData.parts as Parts
const modelOf = (kit: Kit, { model }: Piece) => {
  const found = kit.models.find((m) => m.name === model)
  assert.ok(found, model)
  return found
}
const corners = (kit: Kit, { start, count }: { start: number; count: number }) =>
  new Set(kit.index.subarray(start, start + count)).size
/** Set the listed parts up as meshes, to measure what a player sees. */
function assembled(root: Object3D, near: (piece: Piece) => boolean = () => true) {
  const group = new Group()
  for (const [name, kit] of Object.entries(kits) as ['trestle' | 'abutment', Kit][])
    for (const piece of partsOf(root)[name].filter(near)) {
      const { start, count } = modelOf(kit, piece).levels[0]
      const g = new BufferGeometry()
      g.setAttribute('position', new BufferAttribute(kit.position, 3))
      g.setIndex(new BufferAttribute(kit.index.slice(start, start + count), 1))
      const mesh = new Mesh(g)
      mesh.name = piece.model
      mesh.position.copy(piece.at)
      mesh.quaternion.copy(piece.turn)
      mesh.scale.copy(piece.scale)
      group.add(mesh)
    }
  group.updateMatrixWorld()
  return group
}

test('steel weight follows the full detail vertex cost per metre at a rail height of 25 m', () => {
  const { root, guide } = crossing('steel')
  const arch = vertices(crossing('arch').root) / guide.length
  const steel = vertices(root) / guide.length
  assert.equal(vertices(crossing().root) / guide.length, arch)
  assert.equal(arch.toFixed(2), '236.91')
  assert.equal(steel.toFixed(2), '215.43')
  assert.equal(BRIDGE_COST.steel, Math.ceil((BRIDGE_COST.arch * steel) / arch))

  // Pull the camera back and come in again. Only fittings may disappear.
  const camera = new PerspectiveCamera()
  const visible = (z: number) => {
    camera.position.set(0, 30, z)
    camera.updateMatrixWorld()
    root.traverse((o) => {
      if (o instanceof LOD) o.update(camera)
    })
    let count = 0
    root.traverseVisible((o) => {
      if (seen(o)) count += o.geometry.getAttribute('position').count
    })
    return count
  }
  const far = visible(400)
  assert.equal(far, 20800)
  assert.ok(visible(0) > far)
  assert.equal(visible(400), far)
})

test('steel tower spans alternate with long girders down to 8 m, then give way to concrete piers', () => {
  // Read support stations from the outer corners of the horizontal
  // bearing plates, and count the individual buried concrete foundations.
  for (const height of [25, 8, 7.99]) {
    const { root, field } = crossing('steel', height)
    const mesh = root.getObjectByName('Steel trestles') as Mesh
    const pos = mesh.geometry.getAttribute('position')
    const xs = new Set<number>()
    const feet = new Set<string>()
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i),
        y = pos.getY(i),
        z = pos.getZ(i)
      if (
        Math.abs(y - (5 + height - 2.76)) < 1e-4 &&
        Math.abs(z - (field.profile.ballastTop + 0.54)) < 1e-4
      )
        xs.add(x)
      if (y < 5 && Math.abs(x) < 98) feet.add(`${x},${z}`)
    }
    const corners = [...xs].sort((a, b) => a - b)
    const stations = corners.filter((_, i) => i % 2 === 0).map((x, i) => (x + corners[2 * i + 1]) / 2)
    const tall = height >= 8
    assert.equal(stations.length, tall ? 14 : 10)
    for (let i = 1; i < stations.length; i++) {
      const gap = stations[i] - stations[i - 1]
      const tower = tall && i % 2 === 0
      assert.ok(tower ? gap >= 9 && gap <= 12 : gap >= 18 && gap <= 24, `span ${i} is ${gap} m`)
    }
    assert.equal(feet.size, 4 * (tall ? 6 * 4 : 8))
  }
})

for (const gauge of ['metre', 'standard'] as const) {
  test(`the ${gauge} steel deck carries the track on a graded curve and clears the train`, () => {
    const { root, graph, field, guide } = crossing('steel', 25, gauge, true)
    const rails = buildRail(field, graph, maps)
    const steel = root.getObjectByName('Steel trestles') as Mesh
    const heads = rails.getObjectByName('Rail heads') as Mesh
    const ballast = rails.getObjectByName('Ballast') as Mesh
    for (const fraction of [0.07, 0.31, 0.5, 0.77, 0.94]) {
      const t = guide.sample(guide.length * fraction)
      const down = t.up.clone().negate()
      for (const k of [-1, 1]) {
        const centre = field.profile.gauge / 2 + 0.035
        const rail = new Raycaster(at(t, k * centre, 1), down)
        assert.ok(Math.abs(rail.intersectObject(heads)[0].distance - 1) < 0.002)
        const guard = new Raycaster(at(t, k * (centre - 0.212), 1), down)
        assert.ok(Math.abs(guard.intersectObject(rails)[0].distance - 1.045) < 0.002)
        const tray = new Raycaster(at(t, k * field.profile.ballastToe), down)
        assert.ok(Math.abs(tray.intersectObject(steel)[0].distance - 0.54) < 0.002)
        const side = new Raycaster(at(t, 0, 0.75), t.side.clone().multiplyScalar(k))
        assert.ok(side.intersectObject(steel)[0].distance > field.profile.clear)
      }
      const gravel = new Raycaster(t.origin, down).intersectObject(ballast)[0]
      assert.ok(gravel.distance < 0.54)
    }
  })
}

/** What a timber bridge draws a metre with the camera at `eye`: its deck, and its parts by level. */
function drawn(height: number, eye = v(0, 5 + height + 2, 12)) {
  const { root, guide } = crossing('timber', height)
  let total = vertices(root)
  for (const [name, kit] of Object.entries(kits) as ['trestle' | 'abutment', Kit][])
    for (const piece of partsOf(root)[name]) {
      const far = piece.at.distanceTo(eye)
      if (far > piece.reach) continue
      const level = far < TIMBER_NEAR[0] ? 0 : far < TIMBER_NEAR[1] ? 1 : 2
      const { levels } = modelOf(kit, piece)
      if (levels[level]) total += corners(kit, levels[level])
    }
  return total / guide.length
}

/** Vertices a metre seen from afar, and all that the bays close by add, at each height. */
const TIMBER_TABLE = [
  ['178.70', 43384],
  ['209.61', 51745],
  ['287.97', 75988],
  ['314.03', 74494],
]

test('timber weight follows what a board full of trestle draws at 8, 12, 18 and 25 m', () => {
  // Parts are fine only within 65 m of the camera. So a trestle costs so much a metre seen from
  // afar, and a fixed sum on top for the bays close by, however long it is.
  const arch = vertices(crossing('arch', 12).root) / crossing('arch', 12).guide.length
  const most = RENDER_BUDGET.track / BRIDGE_COST.timber
  const rows = [8, 12, 18, 25].map((height) => {
    const { length } = crossing('timber', height).guide
    const far = drawn(height, v(0, height + 5, 500))
    const close = (drawn(height) - far) * length
    return { far, close, metre: far + close / most }
  })
  assert.deepEqual(
    rows.map(({ far, close }) => [far.toFixed(2), Math.round(close)]),
    TIMBER_TABLE,
  )
  // Derived at 18 m, where the bents stand in two tiers.
  const [low, middling, stacked, tall] = rows.map(({ metre }) => (BRIDGE_COST.arch * metre) / arch)
  assert.equal(BRIDGE_COST.timber, Math.ceil(stacked))
  assert.ok(low < middling && middling < stacked)
  // The tallest, at the limit of the bents, goes no more than a twentieth over what it is charged.
  assert.ok(tall < 1.05 * BRIDGE_COST.timber, `${tall}`)
  const { root } = crossing('timber', 12)
  const bolts = partsOf(root).trestle.filter((p) => p.model === 'Bolt')
  assert.ok(bolts.length > 45 * 8)
  for (const bolt of bolts) assert.ok(bolt.reach <= 60, 'only nearby bays draw the hardware')
})

test('every footing goes down into the ground at each of its corners', () => {
  for (const curve of [false, true])
    for (const height of [8, 12, 18, 25]) {
      const { root, field } = crossing('timber', height, 'standard', curve)
      const stacks = new Map<string, Piece[]>()
      for (const p of partsOf(root).abutment) {
        if (p.model !== 'Footing') continue
        const key = `${p.at.x.toFixed(2)},${p.at.z.toFixed(2)}`
        stacks.set(key, [...(stacks.get(key) ?? []), p])
      }
      assert.ok(stacks.size >= 45)
      for (const stack of stacks.values()) {
        const [lowest] = stack.sort((a, b) => a.at.y - b.at.y)
        const foot = lowest.at.y - 0.52 * lowest.scale.y
        for (const x of [-3.2, 0, 3.2])
          for (const z of [-0.55, 0.55]) {
            const q = v(x, 0, z).multiply(lowest.scale).applyQuaternion(lowest.turn).add(lowest.at)
            assert.ok(foot < field.at(q.x, q.z), `${height} m: ${foot} at ${q.x}, ${q.z}`)
          }
      }
    }
})

test('timber bents have four posts at 4.6 m intervals and stack above 12 m', () => {
  for (const height of [12, 12.01, 25]) {
    const { root } = crossing('timber', height)
    const level = (p: Piece, y: number) => Math.abs(p.at.y - y) < 1e-4
    const caps = partsOf(root)
      .trestle.filter((p) => p.model === 'Cap' && level(p, 5 + height - 1.25 - 0.15))
      .sort((a, b) => a.at.x - b.at.x)
    assert.equal(caps.length, 45)
    for (let i = 1; i < caps.length; i++)
      assert.ok(Math.abs(caps[i].at.x - caps[i - 1].at.x - 4.6) < 1e-4)

    // Through the centre bent, between the front and back sway braces.
    const frame = assembled(root, (p) => Math.abs(p.at.x) < 2)
    const start = v(0, 5 + height - 2, 0)
    const across = new Raycaster(v(0, start.y, -2.5), v(0, 0, 1), 0, 5).intersectObject(frame)
    assert.equal(new Set(across.map((hit) => hit.object)).size, 4)
    assert.ok(across.every((hit) => hit.object.name === 'Post'))
    // In the centre gap a downward ray reaches the sill directly, or the double cap and sill
    // that part the two storeys, and then the sandstone, which goes on into the ground.
    const down = new Raycaster(start, v(0, -1, 0)).intersectObject(frame)
    assert.equal(down[0].object.name, 'Cap')
    const top = down[0].point.y
    assert.ok(Math.abs(top - (height > 12 ? (5 + height - 1.25 + 5.21) / 2 + 0.3 : 5.54)) < 0.03)
    const stone = down.find((hit) => hit.object.name === 'Footing')
    assert.ok(stone && stone.point.y > 5 && stone.point.y < 5.25, `${stone?.point.y}`)
    const feet = partsOf(root).abutment.filter((p) => p.model === 'Footing')
    assert.ok(Math.min(...feet.map((p) => p.at.y - 0.52 * p.scale.y)) < 4.75, 'buried')
  }
})

test('the girts of a trestle run level with its deck and no timber is stretched out of shape', () => {
  for (const curve of [false, true]) {
    const { root } = crossing('timber', 25, 'standard', curve)
    const run = v()
    let level = 0
    for (const piece of partsOf(root).trestle) {
      run.set(1, 0, 0).applyQuaternion(piece.turn)
      assert.ok(Math.abs(piece.turn.length() - 1) < 1e-6)
      assert.ok(piece.scale.y > 0.8 && piece.scale.y < 1.25 && piece.scale.z === 1, piece.model)
      if (piece.model === 'Girt' && Math.abs(run.y) < 0.12) level++
    }
    // Five lines a side, and more than one bay for each.
    assert.ok(level > 5 * 2 * 40, `${level}`)
  }
})

test('bridge weights: arch holds 236.91 verts/m at any height and steel climbs from 172.00 to 215.43', () => {
  // Measured on the straight 210 m standard-gauge crossing, counting every instance:
  // arch   49,752 verts, 236.91/m at 8, 12, 18 and 25 m alike.
  // steel  36,120 (172.00/m), 37,656 (179.31/m), 40,440 (192.57/m) and 45,240 (215.43/m).
  assert.deepEqual(BRIDGE_COST, { arch: 4, steel: 4, timber: 6 })
  const heights = [8, 12, 18, 25] as const
  const measure = (style: Track['style']) =>
    heights.map((height) => {
      const { root, guide } = crossing(style, height)
      return vertices(root) / guide.length
    })
  const arch = measure('arch'),
    steel = measure('steel')
  assert.deepEqual(
    arch.map((n) => n.toFixed(2)),
    ['236.91', '236.91', '236.91', '236.91'],
  )
  assert.deepEqual(
    steel.map((n) => n.toFixed(2)),
    ['172.00', '179.31', '192.57', '215.43'],
  )
  // The docs' derivation still holds at its own height.
  assert.equal(BRIDGE_COST.steel, Math.ceil((BRIDGE_COST.arch * steel[3]) / arch[3]))
})

for (const gauge of ['metre', 'standard'] as const) {
  test(`the ${gauge} timber tray catches the ballast on a grade with both rails at track level`, () => {
    const { root, graph, field, guide } = crossing('timber', 12, gauge, true)
    const rails = buildRail(field, graph, maps)
    const heads = rails.getObjectByName('Rail heads') as Mesh
    const timber = root.getObjectByName('Timber trestles') as Mesh
    assert.equal(root.getObjectByName('Rail heads'), undefined)
    for (const f of [0.07, 0.31, 0.5, 0.77, 0.94]) {
      const t = guide.sample(f * guide.length)
      const down = t.up.clone().negate()
      for (const k of [-1, 1]) {
        const rail = new Raycaster(at(t, k * (field.profile.gauge / 2 + 0.035), 1), down)
        assert.ok(Math.abs(rail.intersectObject(heads)[0].distance - 1) < 0.002)
        const tray = new Raycaster(at(t, k * (field.profile.ballastToe - 0.18)), down)
        assert.ok(Math.abs(tray.intersectObject(timber)[0].distance - 0.54) < 0.002)
        const curb = new Raycaster(at(t, k * (field.profile.ballastToe + 0.07)), down)
        assert.ok(Math.abs(curb.intersectObject(timber)[0].distance - 0.272) < 0.002)
      }
      const fence = new Raycaster(at(t, 0, 0.55), t.side)
      assert.ok(fence.intersectObject(timber)[0].distance > field.profile.clear)
    }
  })
}

test('each bridge style is charged its own weight, and a bridge without one is an arch', () => {
  const styled = (style?: 'arch' | 'steel' | 'timber') => {
    const layout = lines(board(), ['bridge', 'bridge', 'ground'])
    if (!style) return layout
    for (const track of layout.network.tracks) if (track.structure === 'bridge') track.style = style
    return { ...layout, version: 2 as const }
  }
  assert.deepEqual(BRIDGE_COST, { arch: 4, steel: 4, timber: 6 })
  // Two 1,000 m arch or steel bridges use the whole 8,000; the ground line tips it over.
  for (const style of [undefined, 'arch', 'steel'] as const)
    overBudget(styled(style), /layout\.network\.tracks\[2\] brings track to 9000 weighted metres/)
  // Timber weighs more, so the second timber bridge is already too much.
  overBudget(styled('timber'), /layout\.network\.tracks\[1\] brings track to 12000 weighted metres/)
  const one = lines(board(), ['bridge'], 1000)
  one.network.tracks[0].style = 'timber'
  assertRenderBudget(one)
  assert.equal(parseLayout(encodeLayout(one)).network.tracks[0].style, 'timber')
})

test('track length is bounded with heavier weights for viaducts and tunnels', () => {
  const ground = lines(board(), Array<Structure>(8).fill('ground'))
  assertRenderBudget(ground)
  parseLayout(encodeLayout(ground))
  overBudget(
    lines(board(), Array<Structure>(9).fill('ground')),
    /network\.tracks\[8\] brings track to 9000 weighted metres; the limit is 8000 \(bridges count 4×, tunnels 2×\)/,
  )
  assertRenderBudget(lines(board(), ['bridge', 'bridge']))
  overBudget(lines(board(), ['bridge', 'bridge', 'ground']), /tracks\[2\] brings track to 9000/)
  assertRenderBudget(lines(board(), ['tunnel', 'tunnel', 'tunnel', 'tunnel']))
  overBudget(lines(board(), ['tunnel', 'tunnel', 'tunnel', 'tunnel', 'ground']), /tracks\[4\]/)

  // A wildly looping curve within the coordinate bounds is charged for its length.
  const loop = lines(board(), ['ground'], 200)
  const curve: Track = loop.network.tracks[0]
  curve.c1 = { x: 1000, y: 5, z: 1000 }
  curve.c2 = { x: -1000, y: 5, z: -1000 }
  assertRenderBudget(loop)
  loop.network.tracks.push({ ...curve, id: 'again', structure: 'bridge' })
  overBudget(loop, /tracks\[1\] brings track to \d+ weighted metres/)
})

test('vehicles are bounded across all trains', () => {
  const yard = lines(board(), ['ground', 'ground'])
  yard.trains = [consist('a', 'line0', 31), consist('b', 'line1', 31)]
  assertRenderBudget(yard)
  assert.equal(parseLayout(encodeLayout(yard)).trains.length, 2)
  yard.trains[1] = consist('b', 'line1', 32)
  overBudget(
    yard,
    /trains\[1\]\.vehicles brings the layout to 65 vehicles; the limit across all trains is 64/,
  )
})

test('direct checks of edited layouts report rather than crash on broken input', () => {
  const layout = lines(board(), ['ground'])
  layout.network.nodes[0].x = Number.NaN
  assert.throws(() => assertRenderBudget(layout), /tracks\[0\] has invalid coordinates/)
  layout.network.tracks[0].b = 'gone'
  assert.throws(() => assertRenderBudget(layout), /tracks\[0\] refers to a missing node/)
  assert.throws(() => assertRenderBudget({} as Layout), /layout is not a complete layout/)
})
