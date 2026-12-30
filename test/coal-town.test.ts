import assert from 'node:assert/strict'
import test from 'node:test'
import { Mesh } from 'three'
import {
  changePiece,
  duplicatePiece,
  placePiece,
  SCENERY,
  siteProblem,
} from '../src/editor/scenery.ts'
import { PIECE_COST } from '../src/library/layout.ts'
import { RailGraph } from '../src/rail/index.ts'
import { houses, SIDINGS, town } from '../src/village/appalachian/town.ts'
import {
  createVillage,
  type VillagePlacement,
  villageFootprints,
  yardFits,
} from '../src/village/index.ts'
import { Field, surfaceY } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'

/** Section 3.2 of the expansion plan, in station equivalents of 54,000 vertices. */
const caps = { camphouse: 0.22, store: 0.45, chapel: 0.5 }
type Kind = keyof typeof caps

for (const kind of Object.keys(caps) as Kind[]) {
  test(`${kind} grades the raised site through the front steps and buries the footings`, () => {
    const board = emptyLayout('Coal town')
    board.land = 'appalachian'
    board.version = 2
    board.gauge = 'standard'
    board.strokes.push({ x: 0, z: -4, radius: 10, delta: 2 })
    const graph = new RailGraph(board.network)
    const slope = new Field(board, graph)
    const piece = placePiece(board, slope, graph, { kind, x: 0, z: 0, seed: 1 })
    const graded = new Field(board, graph, slope)
    const y = surfaceY(graded, piece)
    const model = createVillage([{ ...piece, kind, y }])
    const foundation = model.root.getObjectByName('village/granite')
    assert.ok(foundation instanceof Mesh)
    const points = foundation.geometry.getAttribute('position')
    const halfDepth = villageFootprints[kind].depth / 2
    let front = 0
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i),
        z = points.getZ(i)
      if (points.getY(i) >= y) continue
      const ground = graded.at(x, z)
      assert.ok(Math.abs(ground - y) < 0.001, `uneven pad at ${x}, ${z}`)
      assert.ok(points.getY(i) < ground, 'footing below grade')
      if (z > halfDepth - 1.5) front++
    }
    assert.ok(front > 0, 'porch piers or stone steps reach the ground')
    const stairs = halfDepth - 0.15
    assert.ok(slope.at(0, stairs) < y - 1, 'the raised centre starts above the street')
    assert.ok(Math.abs(graded.at(0, stairs) - y) < 0.001)
    model.dispose()
  })

  test(`${kind} keeps to the size the editor clears for it and to its share of a board`, () => {
    const { width, depth } = villageFootprints[kind]
    assert.deepEqual(SCENERY[kind].half, [width / 2, depth / 2])
    assert.ok((PIECE_COST[kind] ?? 1) <= caps[kind])
  })
}

const house = (x: number, z: number, seed: number): VillagePlacement => ({
  kind: 'camphouse',
  x,
  y: 0,
  z,
  seed,
})

test('a house keeps its paint and its roof by its seed', () => {
  const paint = (seed: number) => {
    const p = house(0, 0, seed)
    return town.character(p, [p]).paint.getHex()
  }
  const row = [1, 2, 3, 4, 5, 6].map(paint)
  assert.equal(new Set(row).size, SIDINGS)
  assert.deepEqual([1, 2, 3, 4, 5, 6].map(paint), row)
  const own = ['HouseA', 'HouseB', 'HouseC']
  assert.deepEqual(town.models.camphouse?.pivot, [...own, ...own.map((name) => `${name}Bare`)])
})

test('no house of Laurel Gap wears the colour or the roof of the one next door', () => {
  // Five of one seed in a row would all be alike if nobody looked over the fence.
  const row = [0, 14, 28, 42, 56].map((x) => house(x, 0, 4))
  const camp = laurelgap().pieces.filter((p) => p.kind === 'camphouse')
  assert.ok(camp.length > 10)
  for (const table of [row, camp as unknown as VillagePlacement[]]) {
    const looks = houses(table)
    assert.equal(looks.size, table.length)
    for (const p of table)
      for (const q of table) {
        const apart = Math.hypot(p.x - q.x, p.z - q.z)
        const [a, b] = [looks.get(p), looks.get(q)]
        if (p === q || apart >= 26) continue
        assert.notEqual(a?.colour, b?.colour, `${p.x}, ${p.z} and ${q.x}, ${q.z}`)
        if (apart < 17) assert.notEqual(a?.roof, b?.roof, `${p.x}, ${p.z} and ${q.x}, ${q.z}`)
      }
  }
})

test('a house saved close to the track loses its yard, not its place, and can still be moved', () => {
  for (const gauge of ['metre', 'standard'] as const) {
    const board = emptyLayout('Saved')
    board.land = 'appalachian'
    board.version = 2
    board.gauge = gauge
    board.network.nodes.push({ id: 'w', x: -60, y: 5.51, z: 0 }, { id: 'e', x: 60, y: 5.51, z: 0 })
    board.network.tracks.push({ id: 'main', a: 'w', b: 'e', structure: 'ground' })
    const graph = new RailGraph(board.network)
    const field = new Field(board, graph)
    // As near as 2.0.x let its walls come to the middle of the track, side on.
    const saved = { kind: 'camphouse' as const, x: 0, z: 6.15, yaw: Math.PI / 2, scale: 1 }
    const edge = board.width / 2 - 0.5 - villageFootprints.camphouse.walls / 2
    const id = (z: number, x = 0) => placePiece(board, field, graph, { ...saved, x, z }).id
    const near = id(6.15)
    const at = (id: string) => board.pieces.find((p) => p.id === id) ?? assert.fail(id)
    assert.equal(siteProblem(board, field, at(near)), undefined)
    assert.equal(yardFits(field, at(near)), false)
    // Away from the track, along it, and up.
    changePiece(board, field, near, { z: 7.15 })
    changePiece(board, field, near, { x: 1 })
    changePiece(board, field, near, { lift: 0.5 })
    assert.equal(yardFits(field, at(near)), false)
    duplicatePiece(board, field, near)
    // Walls still keep clear.
    assert.throws(() => changePiece(board, field, near, { z: 5 }), /clear of the track/)
    // With room for it, the yard comes back.
    changePiece(board, field, near, { z: 14 })
    assert.equal(yardFits(field, at(near)), true)
    // At the rim of the table as well.
    const rim = placePiece(board, field, graph, { ...saved, x: edge - 0.1, z: 30, yaw: 0 })
    assert.equal(yardFits(field, rim), false)
    changePiece(board, field, rim.id, { x: edge - 4 })
    assert.equal(yardFits(field, rim), true)
  }
})

test('every house of Laurel Gap has room for its yard', () => {
  const layout = laurelgap()
  const field = new Field(layout, new RailGraph(layout.network))
  for (const p of layout.pieces.filter((p) => p.kind === 'camphouse'))
    assert.ok(yardFits(field, p), p.id)
})
