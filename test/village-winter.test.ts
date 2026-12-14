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
  assert.notEqual(winter.geometry, summer.geometry)
  assert.deepEqual(summer.finishes, winter.finishes)
  assert.deepEqual(winter, sample(true))
  assert.notEqual(winter.geometry, sample(true, 10).geometry)
})

test('snow spans the shed ridge and both eaves with an overhanging lip', () => {
  const v = createVillage([at('shed')], true)
  const layer = v.root.getObjectByName('village/lime')
  assert.ok(layer instanceof Mesh)
  const vertices = layer.geometry.attributes.position
  const sides = new Set<number>()
  let ridge = 0
  for (let i = 0; i < vertices.count; i++) {
    const y = vertices.getY(i),
      z = vertices.getZ(i)
    if (Math.abs(z) < 0.01 && y > 4.55) ridge++
    if (Math.abs(z) > 2.21 && y > 2.79) sides.add(Math.sign(z))
  }
  assert.ok(ridge > 8)
  assert.equal(sides.size, 2)
  v.dispose()
})

test('holiday bulbs and the chestnut stall share the night blend without extra scene lights', () => {
  const v = createVillage([at('inn'), at('station')], true)
  const bulbs = v.root.children.filter((mesh) => mesh.name === 'village/bulb')
  assert.equal(bulbs.length, 1)
  const bulb = bulbs[0]
  const glow = v.root.getObjectByName('village/glow')
  assert.ok(bulb instanceof Mesh && glow instanceof Mesh)
  const day = bulb.material.emissiveIntensity
  const count = v.root.children.length
  v.setNight(1)
  assert.ok(bulb.material.emissiveIntensity > day)
  assert.ok(glow.material.visible)
  assert.equal(v.root.children.length, count)
  assert.ok(v.root.children.every((mesh) => mesh instanceof Mesh))
  v.setNight(0)
  assert.equal(bulb.material.emissiveIntensity, day)
  assert.equal(glow.material.visible, false)
  v.dispose()
  const stall = createVillage([at('inn')], true)
  assert.ok(stall.root.getObjectByName('village/bulb') instanceof Mesh)
  stall.dispose()
})
