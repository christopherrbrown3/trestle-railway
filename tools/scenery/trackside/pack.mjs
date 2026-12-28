// Split the raw trackside scene into its base and detail files, as the stock and tipple do.
//
//   node tools/scenery/trackside/pack.mjs            full build into public/village
//   node tools/scenery/trackside/pack.mjs --draft    the draft, into the same place for a look
//
// The maps are WebP, as on the buildings of the town: boards and joints stay as crisp at a quarter
// of the bytes of a Basis texture.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  EXTTextureWebP,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { pack } from '../../stock/pack.mjs'

const root = fileURLToPath(new URL('../../..', import.meta.url))
const workshop = join(root, 'output/scenery', process.argv.includes('--draft') ? 'draft' : '')
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, EXTTextureWebP, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

/** Width and WebP quality of each map in the detail file. The base file has them at half size. */
const maps = { Color: [2048, 76], Relief: [1024, 78], Surface: [1024, 60] }

/** Put the painted sheet back into a packed file as WebP. */
async function dress(raw, path, share) {
  const doc = await io.read(path)
  const sheet = new Map(
    raw
      .getRoot()
      .listTextures()
      .map((t) => [t.getName(), t.getImage()]),
  )
  for (const texture of doc.getRoot().listTextures()) {
    const [size, quality] = maps[texture.getName()]
    const webp = await sharp(sheet.get(texture.getName()))
      .resize(size * share)
      .removeAlpha()
      .webp({ quality, smartSubsample: true, effort: 6 })
      .toBuffer()
    texture.setImage(webp).setMimeType('image/webp')
  }
  for (const extension of doc.getRoot().listExtensionsUsed())
    if (extension.extensionName === 'KHR_texture_basisu') extension.dispose()
  doc.createExtension(EXTTextureWebP).setRequired(true)
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  return io.writeBinary(doc)
}

const temp = await mkdtemp(join(workshop, 'packed-'))
try {
  const source = join(workshop, 'trackside.glb')
  await pack('trackside', source, temp)
  const raw = await io.read(source)
  let total = 0
  for (const [name, share] of [
    ['trackside.glb', 0.5],
    ['trackside-detail.glb', 1],
  ]) {
    const bytes = await dress(raw, join(temp, name), share)
    total += bytes.length
    await writeFile(join(root, 'public/village', name), bytes)
    console.log(name, bytes.length, createHash('sha256').update(bytes).digest('hex'))
  }
  assert.ok(total <= 2.2 * 1024 * 1024, 'The trackside pair exceeds 2.2 MiB')
} finally {
  await rm(temp, { recursive: true, force: true })
}
