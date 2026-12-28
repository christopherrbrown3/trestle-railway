// Pack the land kits for the site: meshopt geometry with byte normals and colours, no textures.
//   node tools/scenery/pack-kits.mjs [rock ...]
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { prune, reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { squeeze } from '../squeeze.mjs'

/** What a kit may weigh on the site, in KiB. */
const LIMIT = { rock: 220, portal: 420, undergrowth: 160, abutment: 330, trestle: 90 }

const root = fileURLToPath(new URL('../..', import.meta.url))
const target = join(root, 'public/scenery')
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

function bytes(attribute, signed) {
  const scale = signed ? 127 : 255
  const from = []
  const size = attribute.getElementSize()
  const to = new (signed ? Int8Array : Uint8Array)(attribute.getCount() * size)
  for (let i = 0; i < attribute.getCount(); i++) {
    attribute.getElement(i, from)
    for (let k = 0; k < size; k++)
      to[i * size + k] = Math.round(Math.max(signed ? -1 : 0, Math.min(1, from[k])) * scale)
  }
  attribute.setArray(to).setNormalized(true)
}

export async function pack(name) {
  const doc = await io.read(join(root, 'output/scenery', `${name}.glb`))
  assert.equal(doc.getRoot().listTextures().length, 0, `${name}: a land kit carries no textures`)
  const seen = new Set()
  let triangles = 0
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh()
    assert.ok(mesh, `${name}: ${node.getName()} is not a mesh`)
    assert.ok(!seen.has(node.getName()), `${name}: two meshes named ${node.getName()}`)
    seen.add(node.getName())
    const [primitive, ...rest] = mesh.listPrimitives()
    assert.equal(rest.length, 0, `${name}: ${node.getName()} has more than one material`)
    triangles += primitive.getIndices().getCount() / 3
    // The kit is drawn with the game's own shader, so nothing needs a material here.
    primitive.setMaterial(null)
    for (const semantic of primitive.listSemantics())
      if (semantic === 'NORMAL' || semantic.startsWith('COLOR'))
        bytes(primitive.getAttribute(semantic), semantic === 'NORMAL')
  }
  await MeshoptEncoder.ready
  await doc.transform(
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    prune({ keepExtras: true, keepAttributes: true }),
  )
  doc.createExtension(KHRMeshQuantization).setRequired(true)
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  const packed = squeeze(await io.writeBinary(doc))
  const limit = LIMIT[name]
  assert.ok(limit && packed.length <= limit * 1024, `${name}: ${packed.length} bytes`)
  await mkdir(target, { recursive: true })
  await writeFile(join(target, `${name}.glb`), packed)
  const hash = createHash('sha256').update(packed).digest('hex')
  console.log(`${name}.glb ${packed.length} bytes, ${triangles} triangles, ${hash}`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await readFile(join(root, 'package.json'))
  const names = process.argv.slice(2)
  for (const name of names.length ? names : Object.keys(LIMIT)) await pack(name)
}
