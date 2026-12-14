import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { Mesh } from 'three'
import { createVillage, type VillageKind, villageFootprints } from '../src/village/index.ts'

const models = Object.keys(villageFootprints) as VillageKind[]
const at = (kind: VillageKind, seed = 3) => ({ kind, x: 0, y: 0, z: 0, seed })

function sample(winter?: boolean, seed = 3) {
  const v = createVillage(
    models.map((kind) => at(kind, seed)),
    winter,
  )
  const hash = createHash('sha256')
  const finishes = new Set<string>()
  for (const child of v.root.children) {
    assert.ok(child instanceof Mesh)
    finishes.add(child.name)
    hash.update(child.name)
    for (const key of ['position', 'color', 'normal', 'uv']) {
      hash.update(child.geometry.attributes[key].array)
    }
    hash.update(child.geometry.index.array)
  }
  v.dispose()
  return { name: v.root.name, finishes, geometry: hash.digest('hex') }
}

test('default construction still selects Lichtensee with the same geometry and finishes', () => {
  const summer = sample()
  assert.equal(summer.name, 'Lichtensee')
  assert.deepEqual(summer, sample(false))
})

test('Wintertal reuses the same paint batches and is reproducible for the same seed', () => {
  const summer = sample()
  const winter = sample(true)
  assert.equal(winter.name, 'Wintertal')
  assert.deepEqual(summer.finishes, winter.finishes)
  assert.deepEqual(winter, sample(true))
  assert.notEqual(winter.geometry, sample(true, 10).geometry)
})
