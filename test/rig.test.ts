import assert from 'node:assert/strict'
import { readdirSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { Mesh, type Object3D, Texture } from 'three'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { STOCK, type Vehicle } from '../src/rail/types.ts'
import { RIG, rigNodes, standin, truckRestX } from './fixtures/rig.ts'

// The rig contract of section 2 in docs/expansions/appalachian.md, checked on every
// stock model: one set of named pivots and markers in the base file, each detail
// level as mesh children under the same pivots, and `Chassis` only on running gear
// centred on the centre line. The stand-ins carry the same tables for the T7-T9
// unit tests. An id without a GLB yet is skipped until the Blender lane builds it.

const root = fileURLToPath(new URL('..', import.meta.url))
const shelf = (directory: string) => readdirSync(join(root, directory)).sort()

/** Parse a shipped file. Only the mesh data is read, so the loader's texture hooks
 * stand in for the decoders a browser provides. */
async function readModel(file: string) {
  const bytes = await readFile(new URL(`../public/stock/${file}`, import.meta.url))
  const data = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
  const loader = new GLTFLoader()
  loader.setMeshoptDecoder(MeshoptDecoder)
  loader.register(() => ({ name: 'KHR_texture_basisu', loadTexture: async () => new Texture() }))
  const gltf = await loader.parseAsync(data, '')
  return { scene: gltf.scene, bytes: bytes.byteLength }
}

function node(object: Object3D, name: string) {
  const result = object.getObjectByName(name)
  assert.ok(result, name)
  return result
}

/** The named nodes that are not meshes: the rig's own nodes, the root excluded. */
function rigNames(scene: Object3D): string[] {
  const names: string[] = []
  scene.traverse((item) => {
    if (item !== scene && !(item instanceof Mesh)) names.push(item.name)
  })
  return names
}

type MeshUse = {
  name: string
  part: string
  finish: string
  level: 'full' | 'middle' | 'far'
  parent: string
  chassis: boolean
}

/** Every mesh, read as `<Part>_<Finish>` with the level suffix of section 2.7.1. */
function meshUses(scene: Object3D): MeshUse[] {
  const uses: MeshUse[] = []
  scene.traverse((item) => {
    if (!(item instanceof Mesh)) return
    const match = /^([^_]+)_(.+?)(_Mid|_Far)?$/.exec(item.name)
    assert.ok(match, `${item.name} is not a <Part>_<Finish> mesh`)
    const [, part, finish, suffix] = match
    const materials = Array.isArray(item.material) ? item.material : [item.material]
    uses.push({
      name: item.name,
      part,
      finish,
      level: suffix === '_Mid' ? 'middle' : suffix === '_Far' ? 'far' : 'full',
      parent: item.parent?.name ?? '',
      chassis: materials.some((material) => material.name === 'Chassis'),
    })
  })
  return uses
}

function near(a: number, b: number, tolerance = 1e-6) {
  assert.ok(Math.abs(a - b) <= tolerance, `${a} should be close to ${b}`)
}

test('every stand-in carries the rig the tables name', () => {
  for (const kind of Object.keys(RIG) as Vehicle[]) {
    const rig = RIG[kind]
    const group = standin(kind)
    assert.deepEqual(
      rigNames(group).sort(),
      [...rigNodes(rig)].sort(),
      `${kind}: the stand-in does not carry one set of named pivots and markers`,
    )
    for (const [index, name] of rig.trucks.entries())
      near(node(group, name).position.x, truckRestX(kind, index))
    for (const use of meshUses(group)) {
      assert.ok(rigNodes(rig).includes(use.part), `${kind}: ${use.name} names no rig part`)
      assert.ok(rig.materials.includes(use.finish), `${kind}: ${use.name} carries ${use.finish}`)
      assert.equal(use.parent, use.part, `${kind}: ${use.name} hangs under ${use.parent}`)
      // `Chassis` rides only on running gear: the part stands on the centre line.
      if (use.chassis) near(node(group, use.part).position.z, 0)
    }
  }
})

test('every shipped stock file carries the rig it belongs to', async () => {
  const files = shelf('public/stock')
  assert.ok(files.length > 0, 'public/stock holds no models')
  // The split-file convention of section 2.7.1: <id>.glb carries the rig and the
  // middle and far levels, <id>-detail.glb the full level. Both map to <id>.
  const groups = new Map<string, { base?: string; detail?: string }>()
  for (const name of files) {
    assert.match(name, /\.glb$/, `${name} is not a .glb model`)
    const kind = name.replace(/\.glb$/, '').replace(/-detail$/, '')
    assert.ok(kind in STOCK, `${name} is not a vehicle the renderer knows`)
    assert.ok(kind in RIG, `${name} has no rig table`)
    const group = groups.get(kind) ?? {}
    if (name.endsWith('-detail.glb')) group.detail = name
    else group.base = name
    groups.set(kind, group)
  }
  for (const [kind, { base, detail }] of groups) {
    const rig = RIG[kind as Vehicle]
    if (base) {
      const { scene, bytes } = await readModel(base)
      assert.ok(bytes <= 6 * 1024 * 1024, `${base} weighs over the 6 MiB single-file cap`)
      if (rig.bytes)
        assert.ok(bytes <= rig.bytes.base * 1024 * 1024, `${base} weighs ${bytes}, over its cap`)
      assert.deepEqual(
        rigNames(scene).sort(),
        [...rigNodes(rig)].sort(),
        `${base} does not carry one set of named pivots and markers`,
      )
      const uses = meshUses(scene)
      assert.ok(uses.length > 0, `${base} has no meshes`)
      for (const use of uses) {
        assert.ok(rigNodes(rig).includes(use.part), `${base}: ${use.name} names no rig part`)
        assert.ok(rig.materials.includes(use.finish), `${base}: ${use.name} carries ${use.finish}`)
        // Each level hangs its meshes under the same pivots.
        assert.equal(use.parent, use.part, `${base}: ${use.name} hangs under ${use.parent}`)
        if (use.chassis) near(node(scene, use.part).position.z, 0)
        if (detail) assert.notEqual(use.level, 'full', `${base} holds the full level too`)
      }
      if (!detail) for (const use of uses) assert.equal(use.level, 'full', `${base} is single level`)
    }
    if (detail) {
      assert.ok(base, `${detail} has no base file to repeat`)
      const { scene, bytes } = await readModel(detail)
      assert.ok(bytes <= 6 * 1024 * 1024, `${detail} weighs over the 6 MiB single-file cap`)
      if (rig.bytes)
        assert.ok(bytes <= rig.bytes.detail * 1024 * 1024, `${detail} weighs ${bytes}, over its cap`)
      const baseScene = (await readModel(base)).scene
      for (const use of meshUses(scene)) {
        assert.equal(use.level, 'full', `${detail} carries a ${use.level} mesh`)
        assert.ok(rigNodes(rig).includes(use.part), `${detail}: ${use.name} names no rig part`)
        assert.ok(rig.materials.includes(use.finish), `${detail}: ${use.name} carries ${use.finish}`)
        // `Chassis` rides only on running gear: the part stands on the centre line.
        if (use.chassis) near(node(baseScene, use.part).position.z, 0)
      }
      // The detail file may repeat the pivot tree as empties with the same names
      // and transforms, to within 0.1 mm, so T13 can graft each mesh onto its pivot.
      for (const name of rigNames(scene)) {
        const pivot = node(baseScene, name)
        const empty = node(scene, name)
        near(empty.position.distanceTo(pivot.position), 0, 0.0001)
      }
    }
  }
  // Every file above maps to a rig table and was checked against it; the ids without
  // a GLB yet are skipped until the Blender lane builds them.
})
