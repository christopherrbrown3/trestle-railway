import assert from 'node:assert/strict'
import test from 'node:test'
import { type Alignment, contactShadows, Field, plantValley } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'

const straight: Alignment = {
  length: () => 100,
  sample: ({ s }) => ({ position: { x: s - 50, z: 0, y: 16 }, tangent: { x: 1, y: 0, z: 0 } }),
}
test('embankments, tunnel cover and bridge clearances follow the track type', () => {
  const data = emptyLayout()
  data.network.nodes = [
    { x: -50, y: 16, z: 0, id: 'a' },
    { x: 50, y: 16, z: 0, id: 'b' },
  ]
  for (const structure of ['ground', 'bridge', 'tunnel'] as const) {
    data.network.tracks = [{ id: 'p', a: 'a', b: 'b', structure }]
    const f = new Field(data, straight)
    assert.equal(f.at(145, -89), 5)
    if (structure === 'ground') assert.ok(Math.abs(f.at(0, 0) - 15.49) < 0.01)
    if (structure === 'bridge') {
      assert.equal(f.at(0, 0), 5)
      assert.ok(Math.abs(f.at(49.9, 0) - 15.49) < 0.01)
    }
    if (structure === 'tunnel') assert.ok(f.at(8, 0) > 23)
  }
})
test('a gauge change alone widens the level cut and invalidates the cached grade', () => {
  const layout = emptyLayout()
  layout.network.tracks = [{ id: 'p', a: 'a', b: 'b', structure: 'ground' }]
  const metre = new Field(layout, straight)
  layout.gauge = 'standard'
  const standard = new Field(layout, straight, metre)
  assert.notEqual(standard.heights, metre.heights)
  assert.deepEqual(standard.heights, new Field(layout, straight).heights)
  assert.equal(standard.at(0, 3), standard.at(0, 0))
  assert.ok(metre.at(0, 3) < metre.at(0, 0))
  assert.ok(standard.at(0, 2, standard.road) > metre.at(0, 2, metre.road))
  layout.gauge = 'metre'
  assert.deepEqual(new Field(layout, straight, standard).heights, metre.heights)
})

test('terrain edits affect only the footprint and are reproducible', () => {
  const data = emptyLayout()
  data.strokes.push(
    { x: 0, z: 0, radius: 6, delta: 3 },
    { x: -45, z: 30, radius: 10, delta: 0, target: 0 },
  )
  const f = new Field(data, straight)
  assert.equal(f.at(0, 0), 8)
  assert.equal(f.at(7, 0), 5)
  assert.equal(f.at(-45, 30), 0)
  const copy = structuredClone(data)
  plantValley(data, f)
  plantValley(copy, new Field(copy, straight))
  assert.deepEqual(copy, data)
})
test('platforms and station platforms follow a running rail on a custom hillside', () => {
  const data = emptyLayout()
  data.network.tracks = [{ id: 'p', a: 'a', b: 'b', structure: 'ground' }]
  for (const [kind, z, lift] of [
    ['platform', 4.7, 0.51],
    ['station', 11.1, 0.91],
  ] as const)
    data.pieces.push({ id: kind, kind, x: 4, z, lift, seed: 1, scale: 1, yaw: 0 })
  const field = new Field(data, straight)
  for (const p of data.pieces) assert.ok(Math.abs(field.at(p.x, p.z) - 15.49) < 0.001)
})

test('a scenery edit shares the grade and updates contact shadows without touching the live board', () => {
  const data = emptyLayout()
  const first = new Field(data, straight)
  const next = structuredClone(data)
  next.pieces.push({ id: 'tree', kind: 'pine', x: 0, z: 0, yaw: 0, lift: 0, scale: 1, seed: 5 })
  const planted = new Field(next, straight, first)
  assert.equal(planted.heights, first.heights)
  assert.notEqual(planted.cover, first.cover)
  contactShadows(planted)
  assert.ok(planted.at(0, 0, planted.cover) > 0.4)
  assert.equal(first.at(0, 0, first.cover), 0)
  const undo = new Field(data, straight, planted)
  contactShadows(undo)
  assert.deepEqual(undo.cover, first.cover)
  assert.equal(undo.heights, planted.heights)
})

test('incremental ground edits and undo restore the exact fresh grade', () => {
  const data = emptyLayout()
  const first = new Field(data, straight)
  let prior = first
  const fresh = () => {
    const changed = new Field(data, straight, prior)
    assert.notEqual(changed.heights, prior.heights)
    const reference = new Field(data, straight)
    for (const attr of ['heights', 'rail', 'road', 'lane', 'site', 'portal', 'floor'] as const)
      assert.deepEqual(changed[attr], reference[attr])
    prior = changed
  }
  data.strokes.push({ x: 0, z: 0, radius: 25, delta: 4 })
  fresh()
  data.pieces.push({ id: 'house', kind: 'chalet', x: 12, z: 0, yaw: 0, lift: 0, scale: 1, seed: 11 })
  fresh()
  data.pieces[0].x = 8
  fresh()
  data.network.tracks.push({ id: 'line', a: 'a', b: 'b', structure: 'ground' })
  fresh()
  data.network.tracks[0].structure = 'tunnel'
  fresh()
  data.lanes = [
    {
      width: 4,
      points: [
        [2, 5],
        [16, 34],
      ],
    },
  ]
  fresh()
  const undo = new Field(emptyLayout(), straight, prior)
  assert.deepEqual(undo.heights, first.heights)
  data.width -= 4
  fresh()
})
