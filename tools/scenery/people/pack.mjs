// Pack the townspeople for the site: small meshopt geometry and one KTX2 sheet.
//   node tools/scenery/people/pack.mjs
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { prune, reorder } from '@gltf-transform/functions'
import { encodeToKTX2 } from 'ktx2-encoder'
import { MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { squeeze } from '../../squeeze.mjs'

/** What the townspeople may weigh on the site, in KiB. */
const LIMIT = 560
/** Steps a metre for positions. A millimetre is finer than any picture shows. */
const GRAIN = 1024
/** Whole numbers whose last bits stay zero pack smaller: a quarter texel, and about two degrees. */
const coarse = (x, most, bits) => Math.min(most, Math.round((x * most) / 2 ** bits) * 2 ** bits)

const root = fileURLToPath(new URL('../../..', import.meta.url))
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
await MeshoptEncoder.ready
const doc = await io.read(join(root, 'output/scenery/people/people.glb'))

const rows = []
for (const node of doc.getRoot().listNodes()) {
  const mesh = node.getMesh()
  assert.ok(mesh, `${node.getName()} is not a mesh`)
  const [primitive, ...rest] = mesh.listPrimitives()
  assert.equal(rest.length, 0, `${node.getName()} has more than one material`)
  const each = (name, make) => {
    const attribute = primitive.getAttribute(name)
    const size = attribute.getElementSize()
    const { array, normalized } = make(attribute.getArray(), attribute.getCount() * size)
    attribute.setArray(array).setNormalized(normalized)
  }
  each('POSITION', (from) => {
    const array = Int16Array.from(from, (x) => Math.round(x * GRAIN))
    return { array, normalized: false }
  })
  node.setScale([1 / GRAIN, 1 / GRAIN, 1 / GRAIN])
  each('NORMAL', (from) => ({
    array: Int8Array.from(from, (x) => coarse(Math.max(-1, Math.min(1, x)), 124, 2)),
    normalized: true,
  }))
  each('TEXCOORD_0', (from) => ({
    array: Uint16Array.from(from, (x) => coarse(Math.max(0, Math.min(1, x)), 65535, 4)),
    normalized: true,
  }))
  for (const name of primitive.listSemantics())
    assert.ok(['POSITION', 'NORMAL', 'TEXCOORD_0'].includes(name), name)
  rows.push([node.getName(), primitive.getIndices().getCount() / 3])
}

const [sheet, ...others] = doc.getRoot().listTextures()
assert.equal(others.length, 0)
const ktx = await encodeToKTX2(sheet.getImage(), {
  isUASTC: false,
  isPerceptual: true,
  isSetKTX2SRGBTransferFunc: true,
  needSupercompression: true,
  generateMipmap: true,
  qualityLevel: 150,
  imageDecoder: async (bytes) => {
    const { data, info } = await sharp(bytes)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
    return { data, width: info.width, height: info.height }
  },
})
sheet.setName('People').setImage(ktx).setMimeType('image/ktx2')
doc.createExtension(KHRTextureBasisu).setRequired(true)

await doc.transform(
  reorder({ encoder: MeshoptEncoder, target: 'size' }),
  prune({ keepAttributes: true }),
)
// All levels of a person share one set of vertices, each with its own triangles. Describing
// separate sets would weigh more than the simplest levels do.
const people = Map.groupBy(doc.getRoot().listNodes(), (node) => node.getName().split('_')[0])
for (const nodes of people.values()) {
  const parts = nodes.map((node) => node.getMesh().listPrimitives()[0])
  const shared = new Map(
    ['POSITION', 'NORMAL', 'TEXCOORD_0'].map((name) => {
      const each = parts.map((part) => part.getAttribute(name))
      const arrays = each.map((attribute) => attribute.getArray())
      const all = new arrays[0].constructor(arrays.reduce((sum, a) => sum + a.length, 0))
      let at = 0
      for (const array of arrays) {
        all.set(array, at)
        at += array.length
      }
      return [name, each[0].clone().setArray(all)]
    }),
  )
  let first = 0
  for (const part of parts) {
    const indices = part.getIndices()
    const count = part.getAttribute('POSITION').getCount()
    indices.setArray(Uint16Array.from(indices.getArray(), (i) => i + first))
    first += count
    for (const [name, attribute] of shared) part.setAttribute(name, attribute)
  }
  assert.ok(first <= 65536)
}
await doc.transform(prune({ keepAttributes: true }))
doc.createExtension(KHRMeshQuantization).setRequired(true)
doc
  .createExtension(EXTMeshoptCompression)
  .setRequired(true)
  .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
const packed = squeeze(await io.writeBinary(doc))
assert.ok(packed.length <= LIMIT * 1024, `people.glb is ${packed.length} bytes`)
await writeFile(join(root, 'public/village/people.glb'), packed)
for (const [name, triangles] of rows) console.log(`${name.padEnd(16)} ${triangles}`)
console.log(`sheet ${ktx.length} bytes`)
console.log(`people.glb ${packed.length} ${createHash('sha256').update(packed).digest('hex')}`)
