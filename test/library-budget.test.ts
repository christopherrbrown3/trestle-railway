import assert from 'node:assert/strict'
import test from 'node:test'
import { InstancedMesh, LOD, Mesh, type Object3D, PerspectiveCamera, Raycaster, Texture } from 'three'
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
import { roadbed, structures } from '../src/view/engineering.ts'
import type { Maps } from '../src/view/materials.ts'
import { at, v } from '../src/view/parts.ts'
import { buildRail } from '../src/view/track.ts'
import { Field, plantValley } from '../src/world/field.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { type Kind, type Layout, objects } from '../src/world/types.ts'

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
    ['camphouse', 389, 366],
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

function vertices(root: Object3D) {
  let total = 0
  root.traverse((o) => {
    if (o instanceof Mesh)
      total += o.geometry.getAttribute('position').count * (o instanceof InstancedMesh ? o.count : 1)
  })
  return total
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
      if (o instanceof Mesh) count += o.geometry.getAttribute('position').count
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

test('timber weight includes every bolt at 12 m and only nearby bays draw the hardware', () => {
  const { root, guide } = crossing('timber', 12)
  const arch = vertices(crossing('arch', 12).root) / guide.length
  const timber = vertices(root) / guide.length
  assert.equal(arch.toFixed(2), '236.91')
  assert.equal(timber.toFixed(2), '338.91')
  assert.equal(BRIDGE_COST.timber, Math.ceil((BRIDGE_COST.arch * timber) / arch))
  const frame = root.getObjectByName('Timber trestles') as Mesh
  assert.equal(vertices(frame), 45827)
  const camera = new PerspectiveCamera()
  const visibleBolts = (z: number) => {
    camera.position.set(0, 12, z)
    camera.updateMatrixWorld()
    root.traverse((o) => {
      if (o instanceof LOD) o.update(camera)
    })
    let count = 0
    root.traverseVisible((o) => {
      if (o instanceof InstancedMesh && o.name === 'Timber bolts') count += o.count
    })
    return count
  }
  assert.equal(visibleBolts(400), 0)
  const near = visibleBolts(2)
  assert.ok(near > 0 && near < 45 * 16)
  assert.equal(visibleBolts(400), 0)
})

test('timber bents have four posts at 4.6 m intervals and stack above 12 m', () => {
  for (const height of [12, 12.01, 25]) {
    const { root, field } = crossing('timber', height)
    const frame = root.getObjectByName('Timber trestles') as Mesh
    const pos = frame.geometry.getAttribute('position')
    // Read the two top corners at the walkway end of every cap.
    const corners = new Set<number>()
    for (let i = 0; i < pos.count; i++) {
      if (
        Math.abs(pos.getY(i) - (5 + height - 1.23)) < 1e-4 &&
        Math.abs(pos.getZ(i) - (field.profile.ballastToe + 1.72)) < 1e-4
      )
        corners.add(pos.getX(i))
    }
    const xs = [...corners].sort((a, b) => a - b)
    assert.equal(xs.length, 90)
    for (let i = 2; i < xs.length; i += 2) assert.ok(Math.abs(xs[i] - xs[i - 2] - 4.6) < 1e-4)

    // Through the centre bent, between the front and back sway braces.
    // A horizontal ray hits both sides of four posts before the walkway knee.
    const start = v(0, 5 + height - 2, 0)
    const posts = new Raycaster(v(0, start.y, -2.5), v(0, 0, 1), 0, 5).intersectObject(frame)
    assert.equal(posts.length, 8)
    for (let i = 0; i < 8; i += 2)
      assert.ok(Math.abs(posts[i + 1].distance - posts[i].distance - 0.34) < 1e-4)
    // In the centre gap a downward ray reaches the mud-sill assembly
    // directly, or the double cap and sill separating the two storeys.
    const sills = new Raycaster(start, v(0, -1, 0)).intersectObject(frame)
    assert.ok(Math.abs(sills[sills.length - 1].point.y - 5.21) < 0.004)
    const top = sills[0].point.y
    assert.ok(Math.abs(top - (height > 12 ? (5 + height - 1.25 + 5.21) / 2 + 0.3 : 5.54)) < 0.004)
    const pad = new Raycaster(v(0.36, 4, field.profile.gauge / 2), v(0, 1, 0)).intersectObject(frame)
    assert.ok(pad[0].point.y < 5 && pad[1].point.y > 5, 'mud sill is buried in the ground')
  }
})

test('bridge weights at 8, 12, 18 and 25 m: arch holds 236.91 verts/m, steel climbs 172.00 to 215.43, timber reaches 527.10 above 12 m', () => {
  // Measured on the straight 210 m standard-gauge crossing, counting every instance:
  // arch   49,752 verts, 236.91/m at 8, 12, 18 and 25 m alike.
  // steel  36,120 (172.00/m), 37,656 (179.31/m), 40,440 (192.57/m) and 45,240 (215.43/m).
  // timber 51,667 (246.03/m), 71,171 (338.91/m), and 110,691 (527.10/m) at 18 and 25 m alike.
  // The weights stay the docs' judgements, derived at steel's 25 m and timber's 12 m.
  assert.deepEqual(BRIDGE_COST, { arch: 4, steel: 4, timber: 6 })
  const heights = [8, 12, 18, 25] as const
  const measure = (style: Track['style']) =>
    heights.map((height) => {
      const { root, guide } = crossing(style, height)
      return vertices(root) / guide.length
    })
  const arch = measure('arch'),
    steel = measure('steel'),
    timber = measure('timber')
  assert.deepEqual(
    arch.map((n) => n.toFixed(2)),
    ['236.91', '236.91', '236.91', '236.91'],
  )
  assert.deepEqual(
    steel.map((n) => n.toFixed(2)),
    ['172.00', '179.31', '192.57', '215.43'],
  )
  assert.deepEqual(
    timber.map((n) => n.toFixed(2)),
    ['246.03', '338.91', '527.10', '527.10'],
  )
  // The docs' derivations still hold at their own heights.
  assert.equal(BRIDGE_COST.steel, Math.ceil((BRIDGE_COST.arch * steel[3]) / arch[3]))
  assert.equal(BRIDGE_COST.timber, Math.ceil((BRIDGE_COST.arch * timber[1]) / arch[1]))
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
