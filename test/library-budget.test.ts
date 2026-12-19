import assert from 'node:assert/strict'
import test from 'node:test'
import {
  assertRenderBudget,
  BRIDGE_COST,
  encodeLayout,
  LayoutError,
  LIMITS,
  PIECE_COST,
  parseLayout,
  RENDER_BUDGET,
} from '../src/library/index.ts'
import { RailGraph, type Structure, type Track, type Train } from '../src/rail/index.ts'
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

test('each bridge style is charged its own weight, and a bridge without one is an arch', () => {
  const styled = (style?: 'arch' | 'steel' | 'timber') => {
    const layout = lines(board(), ['bridge', 'bridge', 'ground'])
    if (!style) return layout
    for (const track of layout.network.tracks) if (track.structure === 'bridge') track.style = style
    return { ...layout, version: 2 as const }
  }
  assert.deepEqual(BRIDGE_COST, { arch: 4, steel: 4, timber: 5 })
  // Two 1,000 m arch or steel bridges use the whole 8,000; the ground line tips it over.
  for (const style of [undefined, 'arch', 'steel'] as const)
    overBudget(styled(style), /layout\.network\.tracks\[2\] brings track to 9000 weighted metres/)
  // Timber weighs more, so the second timber bridge is already too much.
  overBudget(styled('timber'), /layout\.network\.tracks\[1\] brings track to 10000 weighted metres/)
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
