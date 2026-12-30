import assert from 'node:assert/strict'
import test from 'node:test'
import { addRail } from '../src/build/rail-tools.ts'
import { holds, pickAt, pieceAt } from '../src/editor/pick.ts'
import { startCircuit } from '../src/editor/presets.ts'
import {
  changePiece,
  duplicatePiece,
  footprint,
  placePiece,
  removePiece,
  SCENERY,
  siteProblem,
} from '../src/editor/scenery.ts'
import { Session } from '../src/editor/session.ts'
import { dabs, dwell, RATE, REST, type Rest, STEP, sculpt, trail } from '../src/editor/terrain.ts'
import { moveTrain, placeTrain, reformTrain, removeTrain, turnTrain } from '../src/editor/trains.ts'
import { encodeLayout, validateLayout } from '../src/library/index.ts'
import { canPlaceTrain, type Point, RailGraph } from '../src/rail/index.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import { type Layout, objects } from '../src/world/types.ts'

const world = (layout: Layout) => {
  const graph = new RailGraph(layout.network)
  return { graph, field: new Field(layout, graph) }
}
function host(layout: Layout) {
  const h = {
    layout,
    applied: 0,
    fail: false,
    async apply(next: Layout) {
      await Promise.resolve()
      if (h.fail) throw new Error('Graphics failed')
      h.layout = next
      h.applied++
    },
  }
  return h
}
function line(layout: Layout, from: [number, number], to: [number, number]) {
  const y = 5.51
  return addRail(
    layout,
    { kind: 'free', point: { x: from[0], y, z: from[1] } },
    { kind: 'free', point: { x: to[0], y, z: to[1] } },
  )
}

test('undo and redo bring an earlier revision back, and a new edit never reuses one', async () => {
  const h = host(emptyLayout())
  const session = new Session(h)
  const opened = session.revision
  await session.edit((draft) => line(draft, [-60, 0], [60, 0]))
  const laid = session.revision
  assert.notEqual(laid, opened)
  await session.undo()
  assert.equal(session.revision, opened, 'undoing every edit is the layout as it was opened')
  h.fail = true
  await assert.rejects(session.redo())
  assert.equal(session.revision, opened, 'a redo that was never drawn changes nothing')
  h.fail = false
  await session.redo()
  assert.equal(session.revision, laid)
  await session.undo()
  await session.edit((draft) => line(draft, [-60, 20], [60, 20]))
  assert.ok(![opened, laid].includes(session.revision), 'a different edit is a different state')
  await session.undo()
  assert.equal(session.revision, opened)
})

test('a session edits copies, validates them, and undoes and redoes whole layouts', async () => {
  const h = host(emptyLayout())
  const session = new Session(h)
  const original = h.layout
  await session.edit((draft) => line(draft, [-60, 0], [60, 0]))
  assert.equal(original.network.tracks.length, 0, 'the live layout is never edited in place')
  assert.equal(h.layout.network.tracks.length, 1)
  assert.ok(session.canUndo)
  await assert.rejects(
    session.edit((draft) => line(draft, [-60, 0], [-60, 0.01])),
    /at least 5 cm apart/,
  )
  assert.equal(h.applied, 1, 'a failed edit shows nothing')
  // A draft that breaks the file format is refused before it reaches the screen.
  await assert.rejects(
    session.edit((draft) => {
      draft.trains.push({ ...structuredClone(draft.trains[0] ?? {}), id: 'x' } as never)
    }),
  )
  assert.equal(h.applied, 1)
  assert.equal(await session.undo(), true)
  assert.equal(h.layout.network.tracks.length, 0)
  assert.equal(await session.redo(), true)
  assert.equal(h.layout.network.tracks.length, 1)
  assert.equal(await session.redo(), false)
})

test('edits run one at a time and a failed redraw keeps history usable', async () => {
  const h = host(emptyLayout())
  const session = new Session(h)
  const order: number[] = []
  await Promise.all(
    [1, 2, 3].map((i) =>
      session.edit((draft) => {
        order.push(draft.network.tracks.length)
        line(draft, [-100, i * 20], [100, i * 20])
      }),
    ),
  )
  assert.deepEqual(order, [0, 1, 2])
  h.fail = true
  await assert.rejects(session.undo(), /Graphics failed/)
  assert.equal(h.layout.network.tracks.length, 3)
  h.fail = false
  assert.equal(await session.undo(), true)
  assert.equal(h.layout.network.tracks.length, 2)
  assert.equal(session.busy, false)
})

test('a blank board gets an instant circuit with a starter electric and coaches', () => {
  for (const type of ['oval', 'passing'] as const) {
    const layout = emptyLayout()
    const { field } = world(layout)
    const { train } = startCircuit(layout, field, type)
    assert.deepEqual(train.vehicles, ['electric', 'coach', 'coach'])
    assert.equal(layout.trains.length, 1)
    assert.ok(layout.network.tracks.length >= (type === 'passing' ? 9 : 6))
    validateLayout(structuredClone(layout))
  }
})

test('every world object can be placed, turned, resized, lifted, copied and removed', () => {
  const layout = emptyLayout()
  line(layout, [-150, 60], [150, 60])
  const { graph, field } = world(layout)
  let x = -140
  let z = -50
  for (const kind of objects) {
    const room = Math.max(8, SCENERY[kind].half[0] * 2 + 4)
    // Start a second row before a wide building would leave the board.
    if (x + room > 150) [x, z] = [-140, -85]
    const piece = placePiece(layout, field, graph, { kind, x: x + room / 2 - 4, z })
    x += room
    assert.equal(piece.kind, kind)
    changePiece(layout, field, piece.id, { yaw: piece.yaw + Math.PI / 4, scale: 1.2, lift: 0.5 })
  }
  assert.equal(layout.pieces.length, objects.length)
  const fence = layout.pieces.find((p) => p.kind === 'fence')
  assert.ok(fence)
  const copy = duplicatePiece(layout, field, fence.id)
  assert.ok(Math.hypot(copy.x - fence.x, copy.z - fence.z) > 4.5)
  removePiece(layout, copy.id)
  assert.throws(() => removePiece(layout, copy.id), /Pick it again/)
  // The Appalachian kinds make this a format 2 layout, as saving would write it.
  assert.equal(validateLayout({ ...structuredClone(layout), version: 2 }).version, 2)
})

test('buildings stay clear of track and face a nearby line', () => {
  const layout = emptyLayout()
  line(layout, [-150, 0], [150, 0])
  const { graph, field } = world(layout)
  assert.throws(
    () => placePiece(layout, field, graph, { kind: 'church', x: 0, z: 3 }),
    /clear of the track/,
  )
  assert.throws(() => placePiece(layout, field, graph, { kind: 'pine', x: 10, z: 1 }), /Too close/)
  assert.throws(
    () => placePiece(layout, field, graph, { kind: 'chalet', x: 158, z: 40 }),
    /on the board/,
  )
  const station = placePiece(layout, field, graph, { kind: 'station', x: 20, z: -12 })
  // The front (+Z in model space) faces the line to the south.
  const front = { x: Math.sin(station.yaw), z: Math.cos(station.yaw) }
  assert.ok(front.z > 0.99, `station faces the track, yaw ${station.yaw}`)
  assert.ok(station.lift > 0.5, 'a station by the line stands at platform height')
  const platform = placePiece(layout, field, graph, { kind: 'platform', x: -20, z: -5.2 })
  const bench = placePiece(layout, field, graph, { kind: 'bench', x: -20, z: -5.6 })
  assert.equal(bench.lift, platform.lift + 0.4, 'props stand on the platform paving')
  const moved = changePiece(layout, field, bench.id, { x: -20, z: -30 })
  assert.equal(moved.lift, 0, 'moving off the platform sets it back on the ground')
  assert.throws(() => changePiece(layout, field, bench.id, { scale: 9 }), /quarter to four/)
})

test('scenery clears the gauge at the footprint edge, with room for station platforms', () => {
  for (const [gauge, clear, platform] of [
    ['metre', 2.2, 2.2],
    ['standard', 2.6, 1.75],
  ] as const) {
    const layout = emptyLayout()
    layout.gauge = gauge
    line(layout, [-150, 0], [150, 0])
    const { graph, field } = world(layout)
    for (const [kind, gap] of [
      ['lamp', clear],
      ['church', 2.6], // The church keeps its own larger setback on metre gauge.
      ['platform', platform],
      ['depot', platform],
    ] as const) {
      const z = SCENERY[kind].half[1] + gap
      const piece = placePiece(layout, field, graph, { kind, x: 0, z, yaw: 0 })
      assert.equal(siteProblem(layout, field, piece), undefined)
      assert.throws(() => changePiece(layout, field, piece.id, { z: z - 0.05 }), /track/)
      assert.throws(() => placePiece(layout, field, graph, { kind, x: 0, z: 1, yaw: 0 }), /track/)
    }
  }
})

test('the shipped scenery passes the placement rules it was designed with', () => {
  const layout = lichtensee()
  const { field } = world(layout)
  for (const piece of layout.pieces) {
    assert.equal(siteProblem(layout, field, piece), undefined, `${piece.id} ${piece.kind}`)
    assert.equal(footprint(piece).length, 4)
  }
})

test('terrain brushes add bounded strokes along a drag', () => {
  const layout = emptyLayout()
  const { field } = world(layout)
  const dots = trail(
    [
      [0, 0],
      [40, 0],
    ],
    10,
  )
  assert.ok(dots.length >= 9 && dots.length <= 10)
  const raise = sculpt(layout, field, 'raise', [[0, 0]], 10)
  assert.equal(raise[0].delta, 0.9)
  const flat = sculpt(
    layout,
    field,
    'flatten',
    [
      [-170, 0],
      [-150, 0],
    ],
    6,
    7,
  )
  assert.ok(flat.every((s) => s.target === 7 && s.x >= -160))
  const lower = sculpt(
    layout,
    field,
    'lower',
    [
      [10, 10],
      [40, 10],
    ],
    5,
  )
  assert.ok(lower.every((s) => s.delta < 0))
  const after = new Field(layout, new RailGraph(layout.network))
  assert.ok(after.at(0, 0) > field.at(0, 0) + 0.8)
  validateLayout(structuredClone(layout))
})

test('a brush held still goes on building after a moment, at the same pace on any computer', () => {
  const hold = (seconds: number, dt: number) => {
    const rests: Rest[] = []
    let still = 0
    for (let t = 0; t < seconds - 1e-9; t += dt) still = dwell(rests, still, dt, 4, 6)
    return rests
  }
  assert.deepEqual(hold(0.3, 1 / 60), [], 'a tap is one dab and no more')
  const [quick] = hold(2, 1 / 60)
  const [slow] = hold(2, 1 / 25)
  assert.ok(Math.abs(quick.dabs - (2 - REST) * RATE) < 0.1)
  assert.ok(Math.abs(quick.dabs - slow.dabs) < 0.15)
  // One picture that took two seconds does not raise a hill.
  const stalled: Rest[] = []
  dwell(stalled, REST, 2, 0, 0)
  assert.ok(stalled[0].dabs <= 0.05 * RATE + 1e-9)

  const layout = emptyLayout()
  const { field } = world(layout)
  const [first, held] = sculpt(layout, field, 'lower', [[4, 6]], 11, undefined, [quick])
  assert.equal(first.delta, -STEP)
  assert.ok(held.delta < -3 && held.x === 4 && held.z === 6)
  validateLayout(structuredClone(layout))
  const flat = dabs(layout, field, 'flatten', [[4, 6]], 11, 5, [quick])
  assert.equal(flat.length, 1, 'flattening has nothing to add up')
  assert.equal(layout.strokes.length, 2, 'dabs() leaves the layout alone')
})

test('the ground shown under a brush is the ground the stroke leaves', () => {
  const layout = emptyLayout()
  line(layout, [-150, 0], [150, 0])
  const { field, graph } = world(layout)
  const still = field.heights.slice()
  const strokes = sculpt(
    layout,
    field,
    'raise',
    [
      [40, 14],
      [60, 30],
    ],
    11,
  )
  const shown = field.trial(strokes)
  assert.deepEqual(field.heights, still, 'a trial leaves the field alone')
  const made = new Field(layout, graph)
  let most = 0
  for (const [i, y] of made.heights.entries()) {
    most = Math.max(most, y - still[i])
    // The cut face beside a line gets its roughness again, a few centimetres either way.
    assert.ok(Math.abs(y - shown.heights[i]) < 0.1, `${i}: ${y} but showed ${shown.heights[i]}`)
    const x = i % field.stride,
      z = Math.floor(i / field.stride)
    if (x < shown.left || x > shown.right || z < shown.top || z > shown.bottom)
      assert.equal(shown.heights[i], still[i])
  }
  assert.ok(most > 0.8)
})

test('a point on a piece finds the piece, and the one in front of two', () => {
  const layout = emptyLayout()
  const { field, graph } = world(layout)
  const back = placePiece(layout, field, graph, { kind: 'pine', x: 0, z: 0 })
  const front = placePiece(layout, field, graph, { kind: 'pine', x: 0, z: 5 })
  // Seen from the south and well above: up the screen is north and up.
  const project = (p: { x: number; y: number; z: number }) => ({
    x: p.x * 10,
    y: p.z * 7 - (p.y - 5) * 7,
    visible: true,
  })
  const at = (x: number, y: number, reach = 0) => pieceAt(layout, field, project, x, y, reach)?.id
  assert.equal(at(0, 0), front.id, 'the crown of the nearer tree covers the foot of the other')
  assert.equal(at(0, -7 * SCENERY.pine.height), back.id, 'the top of the far tree shows above it')
  assert.equal(at(0, 34), front.id)
  assert.equal(at(300, 0), undefined)
  assert.equal(at(0, 60), undefined)
  assert.equal(at(0, 60, 40), front.id, 'a finger reaches further than a cursor')
})

test('trains are placed, turned, moved and removed without overlapping', () => {
  const layout = emptyLayout()
  const { tracks } = line(layout, [-150, 0], [150, 0])
  const a = placeTrain(layout, { track: tracks[0], s: 100, dir: 1 })
  assert.equal(a.cursor.dir, 1)
  // A second train on top of the first slides along to the nearest free stretch.
  const b = placeTrain(layout, { track: tracks[0], s: 100, dir: 1 })
  assert.ok(Math.abs(b.cursor.s - a.cursor.s) >= 13)
  assert.ok(canPlaceTrain(new RailGraph(layout.network), b, [a]))
  turnTrain(layout, a.id)
  assert.equal(layout.trains[0].cursor.dir, -1)
  moveTrain(layout, b.id, { track: tracks[0], s: 280, dir: 1 })
  assert.ok(layout.trains[1].cursor.s <= 300 - 6)
  assert.throws(() => placeTrain(layout, { track: 'nowhere', s: 0, dir: 1 }))
  removeTrain(layout, a.id)
  assert.equal(layout.trains.length, 1)
  validateLayout(structuredClone(layout))
  const short = emptyLayout()
  const stub = line(short, [0, 0], [20, 0])
  assert.throws(
    () => placeTrain(short, { track: stub.tracks[0], s: 10, dir: 1 }),
    /no room for 42\.0 m/,
  )
})

test('a chosen consist is placed, re-formed and kept clear of other trains', () => {
  const layout = emptyLayout()
  const { tracks } = line(layout, [-150, 0], [150, 0])
  const consist = {
    name: 'Goods',
    vehicles: ['diesel', 'boxcar', 'flatbed'] as const,
    color: '#445566',
  }
  const a = placeTrain(
    layout,
    { track: tracks[0], s: 60, dir: 1 },
    { ...consist, vehicles: [...consist.vehicles] },
  )
  assert.deepEqual([a.name, a.color, a.vehicles.length], ['Goods', '#445566', 3])
  const b = placeTrain(
    layout,
    { track: tracks[0], s: 200, dir: 1 },
    { ...consist, vehicles: [...consist.vehicles] },
  )
  assert.equal(b.name, 'Goods 2', 'names stay distinct')
  // Growing the first train pushes it along to the nearest stretch with room.
  const long = reformTrain(layout, a.id, {
    vehicles: ['electric', 'coach', 'coach', 'coach', 'coach', 'coach'],
  })
  assert.equal(long.name, 'Goods')
  assert.ok(canPlaceTrain(new RailGraph(layout.network), long, [b]))
  assert.throws(
    () =>
      reformTrain(layout, a.id, {
        vehicles: Array(20)
          .fill('coach')
          .map((v, i) => (i ? v : 'electric')),
      }),
    /no room/,
  )
  assert.equal(
    layout.trains[0].vehicles.length,
    6,
    'a refused change leaves the train as it was in the draft',
  )
  validateLayout(structuredClone(layout))
})

test('screen picking prefers trains, then joints, buildings, track and small scenery', () => {
  const layout = emptyLayout()
  const { tracks } = line(layout, [-100, 0], [100, 0])
  const { graph, field } = world(layout)
  placePiece(layout, field, graph, { kind: 'pine', x: 0, z: 10 })
  placePiece(layout, field, graph, { kind: 'inn', x: 40, z: -20 })
  placeTrain(layout, { track: tracks[0], s: 40, dir: 1 })
  const g = new RailGraph(layout.network)
  // A plan view at four pixels per metre.
  const project = (p: Point) => ({ x: 500 + p.x * 4, y: 500 + p.z * 4, visible: true })
  const at = (x: number, z: number) => pickAt(layout, g, field, project, 500 + x * 4, 500 + z * 4)
  assert.equal(at(-60, 0)?.kind, 'train')
  assert.deepEqual(at(-100, 1), { kind: 'node', id: layout.network.tracks[0].a })
  assert.equal(at(30, 0.5)?.kind, 'track')
  assert.equal((at(30, 0) as { s: number }).s.toFixed(0), '130')
  assert.equal(at(40, -20)?.kind, 'piece')
  assert.equal(at(0, 10)?.kind, 'piece')
  assert.equal(at(0, 60), undefined)
  assert.ok(encodeLayout(layout))
})

test('a selected piece is held by its whole outline, and by nothing beyond a finger of it', () => {
  const layout = emptyLayout()
  const { tracks } = line(layout, [-100, 0], [100, 0])
  const { graph, field } = world(layout)
  const pine = placePiece(layout, field, graph, { kind: 'pine', x: 0, z: 10 })
  const g = new RailGraph(layout.network)
  // A three-quarter view at eight pixels per metre: height rises up the screen.
  const project = (p: Point) => ({ x: 500 + p.x * 8, y: 500 + p.z * 8 - p.y * 8, visible: true })
  const foot = project({ x: 0, y: field.at(0, 10), z: 10 })
  const tall = SCENERY.pine.height * pine.scale * 8
  const crown = [foot.x, foot.y - tall * 0.9] as const
  const target = { kind: 'piece', id: pine.id } as const
  const held = (x: number, y: number, reach: number) =>
    holds(layout, g, field, project, x, y, target, reach)
  const picked = pickAt(layout, g, field, project, ...crown)
  assert.notEqual(picked?.id, pine.id, 'the crown alone does not pick the tree')
  assert.ok(held(...crown, 0))
  assert.ok(held(...crown, 22))
  assert.ok(!held(foot.x + 60, foot.y, 0))
  assert.ok(!held(foot.x + 160, foot.y, 22))
  // A line keeps its hold where a building or a train is drawn over it.
  const rail = project({ x: 30, y: field.at(30, 0), z: 0 })
  const track = { kind: 'track', id: tracks[0], s: 0 } as const
  assert.ok(holds(layout, g, field, project, rail.x, rail.y, track))
  assert.ok(!holds(layout, g, field, project, rail.x, rail.y + 80, track))
  const gone = { kind: 'piece', id: 'gone' } as const
  assert.ok(!holds(layout, g, field, project, foot.x, foot.y, gone))
})
