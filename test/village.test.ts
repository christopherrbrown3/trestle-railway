import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  Box3,
  Group,
  type Material,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  type Texture,
  Vector3,
} from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { SHADOWS } from '../src/view/silhouettes.ts'
import {
  createVillage,
  type VillageKind,
  type VillagePlacement,
  villageFootprints,
} from '../src/village/index.ts'
import { Field, surfaceY } from '../src/world/field.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { objects } from '../src/world/types.ts'

const kinds = Object.keys(villageFootprints) as VillageKind[]
const at = (kind: VillageKind, x = 0): VillagePlacement => ({ kind, x, y: 0, z: 0 })
const meshes = (root: Group) => root.children.filter((child) => child instanceof Mesh)
const near = (value: number, expected: number) =>
  assert.ok(Math.abs(value - expected) < 0.0001, `${value} ≈ ${expected}`)

test('Appalachian villages share an opaque shadow mesh per block until the last table leaves', () => {
  const placements = [at('depot'), at('store', 32)]
  const plain = createVillage(placements)
  const a = createVillage(placements, false, null, undefined, true)
  const b = createVillage(placements, false, null, undefined, true)
  const [caster] = meshes(a.root).filter((mesh) => mesh.castShadow)
  assert.equal(meshes(a.root).filter((mesh) => mesh.castShadow).length, 1)
  assert.equal(caster.layers.mask, 1 << SHADOWS)
  assert.equal(caster.layers.test(new PerspectiveCamera().layers), false)
  const casters = meshes(plain.root).filter((mesh) => mesh.castShadow)
  assert.ok(casters.length > 1)
  const positions = (mesh: Mesh) => {
    const { index } = mesh.geometry
    assert.ok(index)
    const points = mesh.geometry.getAttribute('position')
    return Array.from(index.array, (i) => [points.getX(i), points.getY(i), points.getZ(i)])
  }
  assert.deepEqual(positions(caster), casters.flatMap(positions))
  assert.equal(meshes(b.root).find((mesh) => mesh.castShadow)?.geometry, caster.geometry)
  let freed = 0
  caster.geometry.addEventListener('dispose', () => freed++)
  a.dispose()
  assert.equal(freed, 0)
  b.dispose()
  assert.equal(freed, 0, 'the same block is still in use on an ordinary table')
  plain.dispose()
  assert.equal(freed, 1)
})

function checkEnvelopes(winter: boolean) {
  const normal = new Vector3()
  for (const kind of kinds) {
    assert.ok(objects.includes(kind))
    const { width, depth, height } = villageFootprints[kind]
    const v = createVillage([{ ...at(kind), seed: 6 }], winter)
    const box = new Box3()
    for (const mesh of meshes(v.root)) {
      // Soft floor shadows and pools of lamplight do not affect the building pad.
      if (!mesh.material.transparent) box.expandByObject(mesh)
      const { index, attributes } = mesh.geometry
      assert.ok(index && index.count > 0 && index.count % 3 === 0)
      const count = attributes.position.count
      assert.ok(index.array.every((n: number) => n >= 0 && n < count))
      for (const key of ['position', 'normal', 'color', 'uv']) {
        assert.equal(attributes[key].count, count)
        assert.ok(attributes[key].array.every(Number.isFinite))
      }
      for (let i = 0; i < count; i++) {
        normal.fromBufferAttribute(attributes.normal, i)
        near(normal.length(), 1)
      }
    }
    assert.ok(!box.isEmpty(), kind)
    assert.ok(box.min.y <= 0.01 && box.max.y <= height + 0.0001, kind)
    assert.ok(Math.max(-box.min.x, box.max.x) * 2 <= width + 0.0001, kind)
    assert.ok(Math.max(-box.min.z, box.max.z) * 2 <= depth + 0.0001, kind)
    v.dispose()
  }
}

test('the physical models fit their editor envelopes and contain finite indexed geometry', () => {
  checkEnvelopes(false)
})

test('Wintertal models use the same editor envelopes and contain finite indexed geometry', () => {
  checkEnvelopes(true)
})

test('the station fits the raised deck, with a continuous edge 2.2 m from the platform road', () => {
  const layout = lichtensee()
  const { pieces, network } = layout
  const field = new Field(layout, new RailGraph(network))
  const station = pieces.find((p) => p.kind === 'station')
  const road = network.tracks.find((t) => t.id === 'platform-road')
  const rail = network.nodes.find((n) => n.id === road?.a)
  assert.ok(station && rail)
  const deck = pieces.filter((p) => p.kind === 'platform').sort((a, b) => a.x - b.x)
  assert.ok(deck.length >= 2)
  let end = deck[0].x - 6
  for (const p of deck) {
    near(surfaceY(field, p), rail.y)
    const v = createVillage([{ ...p, kind: 'platform', y: surfaceY(field, p) }])
    const box = new Box3().setFromObject(v.root)
    near(box.min.x, end)
    near(box.max.y, rail.y + 0.4)
    near(box.max.y, surfaceY(field, station))
    near(box.min.z, station.z + 3.9)
    near(box.max.z, rail.z - 2.2)
    assert.ok(box.min.y < rail.y - 0.51)
    end = box.max.x
    v.dispose()
  }
  const v = createVillage([{ ...station, kind: 'station', y: surfaceY(field, station) }])
  assert.ok(new Box3().setFromObject(v.root).min.y < rail.y - 0.51)
  v.dispose()
})

test('yaw turns the front towards +X and uniform scale precedes translation', () => {
  const v = createVillage([{ kind: 'platform', x: 17, y: 3, z: -8, yaw: Math.PI / 2, scale: 0.5 }])
  const box = new Box3().setFromObject(v.root)
  near(box.min.x, 15.75)
  near(box.max.x, 18.25)
  near(box.max.y, 3.2)
  near(box.min.z, -11)
  near(box.max.z, -5)
  const paint = v.root.getObjectByName('village/matt')
  assert.ok(paint && new Box3().setFromObject(paint).min.x > 17.8)
  v.dispose()
})

test('equal seeds reproduce a chalet even if a distant object is added first', () => {
  function sample(seed: number, extra = false) {
    const v = createVillage([...(extra ? [at('platform', 320)] : []), { ...at('chalet'), seed }])
    const wood = v.root.getObjectByName('village/fir')
    assert.ok(wood instanceof Mesh)
    const hash = createHash('sha256')
    for (const key of ['position', 'color', 'uv']) hash.update(wood.geometry.attributes[key].array)
    v.dispose()
    return hash.digest('hex')
  }
  assert.equal(sample(19), sample(19, true))
  assert.notEqual(sample(19), sample(20))
})

test('nearby props share draws, distant batches reuse paint and disposal releases each resource once', async () => {
  const v = createVillage([at('lamp'), at('lamp', 5), at('lamp', 360)])
  await v.ready
  const scene = new Group()
  scene.add(v.root)
  const bulbs = meshes(v.root).filter((mesh) => mesh.name === 'village/bulb')
  assert.equal(bulbs.length, 2)
  assert.equal(bulbs[0].material, bulbs[1].material)
  assert.equal(bulbs[0].geometry.index.count, 2 * bulbs[1].geometry.index.count)
  const materials = new Set<Material>(),
    maps = new Set<Texture>()
  let geometries = 0,
    paints = 0,
    textures = 0
  const batches = meshes(v.root)
  for (const mesh of batches) {
    mesh.geometry.addEventListener('dispose', () => geometries++)
    materials.add(mesh.material)
    if (mesh.material.map) maps.add(mesh.material.map)
  }
  for (const m of materials) m.addEventListener('dispose', () => paints++)
  for (const t of maps) t.addEventListener('dispose', () => textures++)
  assert.ok(maps.size > 0)
  v.dispose()
  v.dispose()
  assert.equal(geometries, batches.length)
  assert.equal(paints, materials.size)
  // The soft spots of the lamps and shadows serve every layout and the trains, so they stay.
  assert.equal(textures, [...maps].filter((map) => map.name !== 'Soft').length)
  assert.equal(v.root.children.length, 0)
  assert.equal(scene.children.length, 0)
})

test('night blend lights rooms, enamel signs, pendants and ground pools without adding scene lights', () => {
  const v = createVillage([at('station')])
  const parts = meshes(v.root)
  const glow = parts.find((m) => m.name === 'village/glow')
  assert.ok(glow)
  assert.equal(glow.material.visible, false)
  for (const name of ['glass', 'prints', 'bulb']) {
    const m = parts.find((p) => p.name === `village/${name}`)?.material
    assert.ok(m instanceof MeshStandardMaterial)
    const day = m.emissiveIntensity
    v.setNight(0.5)
    const dusk = m.emissiveIntensity
    v.setNight(1)
    const night = m.emissiveIntensity
    assert.ok(day < dusk && dusk < night)
    assert.equal(glow.material.visible, true)
    v.setNight(2)
    near(m.emissiveIntensity, night)
    v.setNight(-1)
    near(m.emissiveIntensity, day)
  }
  assert.equal(glow.material.visible, false)
  // Where the film lays the light over the picture, the painted pools give way to it.
  v.setNight(1, false)
  assert.equal(glow.material.visible, false)
  v.setNight(1)
  assert.equal(glow.material.visible, true)
  v.setNight(0)
  assert.equal(v.root.children.length, parts.length)
  v.dispose()
})

test('parallel edits retain untouched village blocks until their final owner leaves', () => {
  const house = at('chalet')
  const first = createVillage([house])
  const cancelled = createVillage([house, at('bench', 240)])
  const accepted = createVillage([house, at('lamp', 245)])
  const rebuilt = createVillage([{ ...house, y: 1 }])
  const frost = createVillage([house], true)
  const wood = (scene: typeof first) => {
    const m = scene.root.getObjectByName('village/fir')
    assert.ok(m instanceof Mesh)
    return m
  }
  const buffer = wood(first).geometry
  let released = 0
  buffer.addEventListener('dispose', () => released++)
  assert.equal(wood(cancelled).geometry, buffer)
  assert.equal(wood(accepted).geometry, buffer)
  assert.notEqual(wood(rebuilt).geometry, buffer)
  assert.notEqual(wood(frost).geometry, buffer)
  assert.notEqual(wood(accepted).material, wood(first).material)
  cancelled.dispose()
  cancelled.dispose()
  first.dispose()
  assert.equal(released, 0)
  accepted.dispose()
  assert.equal(released, 1)
  rebuilt.dispose()
  frost.dispose()
})
