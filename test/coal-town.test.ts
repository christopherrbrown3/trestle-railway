import assert from 'node:assert/strict'
import test from 'node:test'
import { Box3, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { placePiece, SCENERY } from '../src/editor/scenery.ts'
import { PIECE_COST } from '../src/library/layout.ts'
import { RailGraph } from '../src/rail/index.ts'
import { createVillage, villageFootprints } from '../src/village/index.ts'
import { Field, surfaceY } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'

const caps = { camphouse: 0.22, store: 0.45, chapel: 0.5 }
type Kind = keyof typeof caps
const at = (kind: Kind, seed: number) => ({ kind, seed, x: 0, y: 0, z: 0 })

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

  test(`${kind} accounts for its most expensive variant including decals, with solids inside the editor pad`, () => {
    const { width, depth, height } = villageFootprints[kind]
    assert.deepEqual(SCENERY[kind].half, [width / 2, depth / 2])
    let maximum = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const model = createVillage([at(kind, seed)])
      const box = new Box3()
      let vertices = 0
      for (const mesh of model.root.children) {
        assert.ok(mesh instanceof Mesh)
        vertices += mesh.geometry.getAttribute('position').count
        if (!mesh.material.transparent) box.expandByObject(mesh)
      }
      assert.ok(Math.max(-box.min.x, box.max.x) <= width / 2)
      assert.ok(Math.max(-box.min.z, box.max.z) <= depth / 2)
      assert.ok(box.min.y < -0.5 && box.max.y <= height)
      maximum = Math.max(maximum, vertices)
      model.dispose()
    }
    assert.ok(maximum <= 54000 * caps[kind], `${kind} uses ${maximum} vertices`)
    assert.equal(PIECE_COST[kind], maximum / 54000)
  })
}

test('paint and porch are repeatable by house seed and vary along a row', () => {
  function sample(seed: number, neighbour = false) {
    const v = createVillage([
      ...(neighbour ? [{ ...at('store', 12), x: 200 }] : []),
      at('camphouse', seed),
    ])
    const siding = v.root.getObjectByName('village/clapboard')
    const porch = v.root.children.filter((child) => child.name === 'village/timber').at(-1)
    assert.ok(siding instanceof Mesh && porch instanceof Mesh)
    const paint = siding.geometry.getAttribute('color').array
    const timber = porch.geometry.getAttribute('position')
    // The posts and rails are forward of the end wall. Their span and
    // depth distinguish the three porches independently of the paint.
    const rail = new Box3()
    const point = new Vector3()
    for (let i = 0; i < timber.count; i++) {
      if (timber.getZ(i) > 3.5 && timber.getY(i) > 1 && timber.getY(i) < 1.6) {
        rail.expandByPoint(point.fromBufferAttribute(timber, i))
      }
    }
    assert.ok(!rail.isEmpty())
    v.dispose()
    return { paint, rail }
  }
  const row = [1, 2, 3, 4].map((seed) => sample(seed))
  for (const [i, model] of row.entries()) {
    assert.deepEqual(sample(i + 1, true), model)
    if (i) assert.notDeepEqual(row[i - 1].paint.slice(0, 3), model.paint.slice(0, 3))
  }
  assert.equal(new Set(row.map(({ rail }) => JSON.stringify(rail.max))).size, 3)
})

test('the mountain reflections stay unlit through golden hour and light at dusk', () => {
  for (const kind of Object.keys(caps) as Kind[]) {
    const model = createVillage([at(kind, 1)])
    const windows = model.root.getObjectByName('village/panes')
    assert.ok(windows instanceof Mesh && windows.material instanceof MeshStandardMaterial)
    model.setNight(0.2)
    assert.equal(windows.material.emissiveIntensity, 0)
    model.setNight(1)
    assert.ok(windows.material.emissiveIntensity > 0)
    model.dispose()
  }
})
