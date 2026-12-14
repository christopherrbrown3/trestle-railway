import assert from 'node:assert/strict'
import test from 'node:test'
import { RailGraph } from '../src/rail/index.ts'
import { elevation, watercourse } from '../src/world/elevation.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'

test('a new tunnel in a meadow keeps clearance under a rounded ridge and honours raised ground', () => {
  const plan = emptyLayout()
  plan.network.nodes = [
    { id: 'a', x: -32, y: 5.51, z: 0 },
    { id: 'b', x: 32, y: 5.51, z: 0 },
  ]
  plan.network.tracks = [{ id: 'bore', a: 'a', b: 'b', structure: 'tunnel' }]
  const rails = new RailGraph(plan.network)
  const hill = new Field(plan, rails)
  for (let x = -30; x <= 30; x++) assert.ok(hill.at(x, 0) > 13)
  assert.ok(hill.at(0, 0) > hill.at(0, 10) + 2)
  assert.ok(hill.at(0, 0) > hill.at(-31, 0) + 2)
  assert.equal(hill.at(0, 26), 5)
  plan.strokes.push({ x: 0, z: 0, radius: 12, delta: 8 })
  const raised = new Field(plan, rails, hill)
  assert.ok(raised.at(0, 0) > hill.at(0, 0) + 1)
  plan.network.tracks.length = 0
  const clear = new Field(plan, new RailGraph(plan.network), raised)
  assert.equal(clear.at(0, 0), 13)
  assert.equal(clear.at(18, 0), 5)
})

test('Lichtensee is connected with two switches and fully independent working copies', () => {
  const a = lichtensee(),
    b = lichtensee()
  const ids = new Set(a.network.nodes.map((n) => n.id))
  const count = new Map<string, number>()
  for (const track of a.network.tracks) {
    for (const id of [track.a, track.b]) {
      assert.ok(ids.has(id))
      count.set(id, (count.get(id) ?? 0) + 1)
    }
  }
  assert.ok([...count.values()].every((n) => n === 2 || n === 3))
  assert.equal([...count.values()].filter((n) => n === 3).length, 2)
  assert.equal(a.network.tracks.filter((t) => t.structure === 'bridge').length, 2)
  assert.equal(a.network.tracks.filter((t) => t.structure === 'tunnel').length, 1)
  assert.deepEqual(a, b)
  a.trains[0].speed = 0
  assert.notEqual(b.trains[0].speed, 0)
  assert.equal(emptyLayout().network.tracks.length, 0)
})
test('river bed and meadow leave clearance above and below the water table', () => {
  for (let z = -159; z <= 159; z += 2) assert.ok(elevation(watercourse(z).center, z, 'alpine') < 0)
  for (let x = 88; x <= 156; x++) assert.ok(Math.abs(elevation(x, 62, 'alpine') - 25.5) < 1)
})

test('the upstream bend hides the back edge behind a ridge without damming the river', () => {
  const inlet = watercourse(-119).center
  assert.ok(inlet - watercourse(-155).center > 18)
  assert.ok(elevation(inlet, -151, 'alpine') > 15)
  for (let z = -159; z < -117; z++) {
    const mid = watercourse(z).center
    for (let x = -3; x <= 3; x++) assert.ok(elevation(mid + x, z, 'alpine') < 0)
    assert.ok(Math.abs(mid - watercourse(z + 1).center) < 1.5)
  }
})
