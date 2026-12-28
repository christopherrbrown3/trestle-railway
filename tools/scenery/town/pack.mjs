// Pack the three levels that build.py wrote into the pair of files the game loads.
//
//   node tools/scenery/town/pack.mjs
//
// town.glb holds the sheet and the middle and far levels, town-detail.glb the full level alone.
// The sheet is WebP: brick and boards keep their joints at half the bytes of a Basis texture.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization } from '@gltf-transform/extensions'
import { mergeDocuments, prune, reorder, unpartition } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { squeeze } from '../../squeeze.mjs'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const workshop = join(root, 'output/scenery/town')
await MeshoptEncoder.ready
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const read = async (level) => io.readBinary(await readFile(join(workshop, `${level}.glb`)))

/** Colour in full, relief and roughness at half of it. */
async function dress(doc) {
  const maps = {}
  for (const [name, size, quality] of [
    ['Color', 2048, 72],
    ['Relief', 1024, 74],
    ['Surface', 512, 60],
  ]) {
    const bytes = await sharp(join(workshop, `${name}.png`))
      .resize(size)
      .webp({ quality, smartSubsample: true, effort: 6 })
      .toBuffer()
    maps[name] = doc.createTexture(name).setImage(bytes).setMimeType('image/webp')
    console.log(`  ${name} ${bytes.length}`)
  }
  doc.createExtension(EXTTextureWebP).setRequired(true)
  for (const m of doc.getRoot().listMaterials())
    m.setBaseColorTexture(maps.Color)
      .setNormalTexture(maps.Relief)
      .setMetallicRoughnessTexture(maps.Surface)
      .setMetallicFactor(0)
      .setRoughnessFactor(1)
}

/** Steps a metre for positions: a millimetre. */
const GRAIN = 1024
/**
 * The game puts the parts together itself, so the file holds small whole numbers in attributes of
 * its own: they pack to about two thirds. The steps are two degrees, a quarter of a texel and 64
 * shades, finer than anyone sees. The last number of a shade is the kind of surface, 0 to 3.
 */
const store = {
  POSITION: ['POSITION', Int16Array, [GRAIN, GRAIN, GRAIN]],
  NORMAL: ['_FACING', Int8Array, [31, 31, 31]],
  TEXCOORD_0: ['_SPOT', Uint16Array, [4096, 4096]],
  COLOR_0: ['_SHADE', Uint8Array, [63, 63, 63, 255 / 64]],
}

/**
 * Lay every part of a building end to end in one mesh, and note where each begins. A mesh of its
 * own for every window and bracket would cost more in headers than in geometry.
 */
function combine(doc) {
  const root = doc.getRoot()
  const buffer = root.listBuffers()[0]
  const [satin, ...rest] = root.listMaterials()
  const heads = root.listNodes().filter((node) => node.getExtras().places)
  for (const head of heads) {
    const pivot = head.getParentNode()
    const name = pivot.getName()
    const [, , level] = head.getName().split('_')
    const suffix = level ? `_${level}` : ''
    const mine = pivot
      .listChildren()
      .filter((n) => n.getMesh() && n.getName().endsWith(`_Satin${suffix}`))
      .sort((a, b) => (a.getName() < b.getName() ? -1 : 1))
    const data = { POSITION: [], NORMAL: [], TEXCOORD_0: [], COLOR_0: [] }
    const index = []
    const parts = []
    let points = 0
    for (const node of mine) {
      const prims = node.getMesh().listPrimitives()
      assert.equal(prims.length, 1, node.getName())
      const count = prims[0].getAttribute('POSITION').getCount()
      const faces = prims[0].getIndices()
      const part = node.getName().slice(name.length + 1).split('_Satin')[0]
      parts.push([part, points, count, index.length, faces.getCount()])
      for (const [key, out] of Object.entries(data)) {
        const a = prims[0].getAttribute(key)
        const at = []
        for (let i = 0; i < count; i++) {
          a.getElement(i, at)
          out.push(...at)
        }
      }
      for (let i = 0; i < faces.getCount(); i++) index.push(points + faces.getScalar(i))
      points += count
    }
    const whole = doc.createPrimitive().setMaterial(satin)
    for (const [key, values] of Object.entries(data)) {
      const type = { TEXCOORD_0: 'VEC2', COLOR_0: 'VEC4' }[key] ?? 'VEC3'
      const [name, Kind, most] = store[key]
      const array = Kind.from(values, (x, i) => Math.round(x * most[i % most.length]))
      const accessor = doc.createAccessor().setBuffer(buffer).setType(type)
      whole.setAttribute(name, accessor.setArray(array))
    }
    const short = points < 65536 ? new Uint16Array(index) : new Uint32Array(index)
    whole.setIndices(doc.createAccessor().setBuffer(buffer).setType('SCALAR').setArray(short))
    for (const node of mine) {
      node.getMesh().dispose()
      if (node !== head) node.dispose()
    }
    head.setName(`${name}_Parts${suffix}`)
    head.setScale([1 / GRAIN, 1 / GRAIN, 1 / GRAIN])
    head.setMesh(doc.createMesh(head.getName()).addPrimitive(whole))
    head.setExtras({ ...head.getExtras(), parts: JSON.stringify(parts) })
  }
  for (const m of rest) m.dispose()
}

async function finish(doc, name) {
  const scenes = doc.getRoot().listScenes()
  for (const other of scenes.slice(1)) {
    for (const node of other.listChildren()) scenes[0].addChild(node)
    other.dispose()
  }
  // One pivot for each building, whichever level its meshes came with.
  const pivots = new Map()
  for (const node of scenes[0].listChildren()) {
    const held = pivots.get(node.getName())
    if (!held) pivots.set(node.getName(), node)
    else {
      for (const child of node.listChildren()) held.addChild(child)
      node.dispose()
    }
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder }), unpartition())
  combine(doc)
  // The numbers that were joined above are still in the file.
  await doc.transform(
    prune({ keepLeaves: true, keepAttributes: true, keepExtras: true }),
    unpartition(),
  )
  doc.createExtension(KHRMeshQuantization).setRequired(true)
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  const bytes = squeeze(await io.writeBinary(doc))
  await writeFile(join(root, 'public/village', name), bytes)
  console.log(name, bytes.length, createHash('sha256').update(bytes).digest('hex'))
  return bytes.length
}

const base = await read('Mid')
mergeDocuments(base, await read('Far'))
await dress(base)
const total = (await finish(base, 'town.glb')) + (await finish(await read('Full'), 'town-detail.glb'))
assert.ok(total <= 2.6 * 1024 * 1024, `The town exceeds its share: ${total} bytes`)
