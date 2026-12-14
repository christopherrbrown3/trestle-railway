import assert from 'node:assert/strict'
import test from 'node:test'
import { type Alignment, Field, plantValley } from '../src/world/field.ts'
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
