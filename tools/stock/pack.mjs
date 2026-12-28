import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { prune, reorder } from '@gltf-transform/functions'
import { encodeToKTX2 } from 'ktx2-encoder'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import * as KTX from 'three/addons/libs/ktx-parse.module.js'
import { squeeze } from '../squeeze.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

function rig(doc) {
  const pivots = new Map()
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getMesh())
      pivots.set(node.getName(), [node.getParentNode()?.getName(), node.getMatrix()])
  }
  return pivots
}

function level(name) {
  return name.endsWith('_Mid') ? 'Mid' : name.endsWith('_Far') ? 'Far' : 'Full'
}

function validateInput(id, doc) {
  const seen = new Set()
  const finishes = { Full: new Set(), Mid: new Set(), Far: new Set() }
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName()
    if (!name || seen.has(name)) throw new Error(`${id}: unnamed or duplicate node "${name}"`)
    seen.add(name)
    const mesh = node.getMesh()
    if (!mesh) continue
    const [part, finish, suffix, ...extra] = name.split('_')
    const parent = node.getParentNode()
    const primitives = mesh.listPrimitives()
    if (
      !parent ||
      parent.getMesh() ||
      parent.getName() !== part ||
      !finish ||
      extra.length ||
      (suffix !== undefined && suffix !== 'Mid' && suffix !== 'Far') ||
      primitives.length !== 1 ||
      primitives[0].getMaterial()?.getName() !== finish
    )
      throw new Error(`${id}: expected <pivot>_<finish> with optional _Mid or _Far, got ${name}`)
    if (!node.getMatrix().every((v, i) => v === (i % 5 === 0 ? 1 : 0)))
      throw new Error(`${id}: ${name} must be an identity mesh under its pivot`)
    finishes[level(name)].add(finish)
  }
  for (const [key, set] of Object.entries(finishes)) {
    if (!set.size) throw new Error(`${id}: missing authored ${key} mesh nodes`)
  }
  const { Full, Mid, Far } = finishes
  // The Northern's middle level hangs its cab lining on the dials' draw, and nothing else.
  const folded = id === 'northern' ? new Set(['Interior']) : new Set()
  if (!Full.difference(Mid).isSubsetOf(folded) || !Mid.isSubsetOf(Full))
    throw new Error(`${id}: Mid material set differs from Full`)
  if (!Far.isSubsetOf(Full)) throw new Error(`${id}: unknown Far finish`)
  const slots = doc
    .getRoot()
    .listMaterials()
    .map((m) => m.getName())
  if (
    slots.length !== Full.size ||
    new Set(slots).size !== Full.size ||
    slots.length > (id === 'northern' ? 12 : id === 'hopper' ? 8 : 11)
  )
    throw new Error(`${id}: duplicate, unused or excess material slots`)
}

// getElement decodes normalized integers. Blender bakes COLOR_0 as normalized
// uint16, so scaling the raw array as floats would turn almost every value white.
function quantize(attribute, signed) {
  const scale = signed ? 127 : 255
  const bytes = signed
    ? new Int8Array(attribute.getArray().length)
    : new Uint8Array(attribute.getArray().length)
  const values = []
  let offset = 0
  for (let i = 0; i < attribute.getCount(); i++) {
    attribute.getElement(i, values)
    for (const v of values)
      bytes[offset++] = Math.round(Math.max(signed ? -1 : 0, Math.min(1, v)) * scale)
  }
  attribute.setArray(bytes).setNormalized(true)
}

/**
 * Steps a metre for positions and across the sheet for UVs: half a millimetre and a quarter of a
 * texel. The bits below them show nowhere, and without them the geometry packs a third smaller.
 */
const GRAIN = { hopper: { POSITION: 2048, TEXCOORD_0: 4096 } }

function prepareGeometry(id, doc) {
  const converted = new Set()
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const primitive of mesh.listPrimitives()) {
      const material = primitive.getMaterial()
      if (
        primitive.getAttribute('POSITION')?.getType() !== 'VEC3' ||
        primitive
          .listSemantics()
          .some(
            (key) =>
              (key === 'POSITION' || key.startsWith('TEXCOORD_')) &&
              primitive.getAttribute(key).getComponentType() !== 5126,
          )
      )
        throw new Error(`${mesh.getName()}: expected float positions and UVs`)
      for (const info of [
        material.getBaseColorTextureInfo(),
        material.getNormalTextureInfo(),
        material.getEmissiveTextureInfo(),
        material.getMetallicRoughnessTextureInfo(),
      ]) {
        if (info && !primitive.getAttribute(`TEXCOORD_${info.getTexCoord()}`))
          throw new Error(
            `${mesh.getName()}: missing UV${info.getTexCoord()} for ${material.getName()}`,
          )
      }
      for (const [semantic, steps] of Object.entries(GRAIN[id] ?? {})) {
        const attribute = primitive.getAttribute(semantic)
        if (!attribute || converted.has(attribute)) continue
        attribute.setArray(attribute.getArray().map((x) => Math.round(x * steps) / steps))
        converted.add(attribute)
      }
      for (const semantic of ['NORMAL', 'COLOR_0']) {
        const attribute = primitive.getAttribute(semantic)
        if (!attribute) throw new Error(`${mesh.getName()}: missing ${semantic}`)
        if (converted.has(attribute)) continue
        quantize(attribute, semantic === 'NORMAL')
        converted.add(attribute)
      }
    }
  }
  doc.createExtension(KHRMeshQuantization).setRequired(true)
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
}

// The hopper has one draw for the entire body including its reporting marks. The body and the
// coal share Tinplate, prints included, on both levels, so the game holds one colour map.
// Far shares the finish names but uses plain vertex colours and has no UVs.
function bindHopperAtlases(doc, detail) {
  const root = doc.getRoot()
  const maps = new Map(root.listTextures().map((t) => [t.getName(), t]))
  const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]))
  const primitive = (name) => nodes.get(name)?.getMesh()?.listPrimitives()[0]
  const relief = maps.get('Relief')
  const colour = maps.get('Tinplate')
  for (const name of ['Body_Enamel', 'Load_Coal']) {
    const near = primitive(detail ? name : `${name}_Mid`)
    const material = near?.getMaterial()
    if (
      !colour ||
      !relief ||
      !material ||
      material.getBaseColorTexture() ||
      material.getNormalTexture()
    )
      throw new Error(`hopper: missing or mismatched atlas inputs for ${name}`)
    if (!detail) {
      const far = primitive(`${name}_Far`)
      if (!far || far.getMaterial() !== material || far.getAttribute('TEXCOORD_0'))
        throw new Error(`hopper: expected a map-free Far mesh for ${name}`)
      far.setMaterial(material.clone())
    }
    material.setBaseColorTexture(colour).setNormalTexture(relief).setNormalScale(0.88)
  }
}

// On the passenger cars and wide cab, only Mid lettering uses the Boards
// atlas. Full lettering has geometry and no UVs.
function bindAtlases(id, doc, detail) {
  if (id === 'hopper') return bindHopperAtlases(doc, detail)
  const passenger = id === 'daycoach' || id === 'observation'
  if (!passenger && id !== 'widecab') return
  const materials = new Map(
    doc
      .getRoot()
      .listMaterials()
      .map((m) => [m.getName(), m]),
  )
  const boards = doc
    .getRoot()
    .listTextures()
    .find((t) => t.getName() === 'Boards')
  const instruments = materials.get('Instruments')
  const interior = materials.get('Interior')
  const satin = materials.get('Satin')
  if (
    !boards ||
    !instruments ||
    satin?.getBaseColorTexture()?.getName() !== 'Tinplate' ||
    satin.getNormalTexture()?.getName() !== 'Relief' ||
    satin.getNormalTextureInfo().getTexCoord() !== 0 ||
    satin.getBaseColorTextureInfo().getTexCoord() !== 0 ||
    interior?.getBaseColorTexture()?.getName() !== 'Lining' ||
    interior.getBaseColorTextureInfo().getTexCoord() !== 0 ||
    (passenger &&
      (interior.getEmissiveTexture() !== interior.getBaseColorTexture() ||
        interior.getEmissiveTextureInfo()?.getTexCoord() !== 1))
  )
    throw new Error(`${id}: missing or mismatched stock atlas bindings`)
  instruments.setBaseColorTexture(detail ? null : boards)
  if (passenger) instruments.setEmissiveTexture(detail ? null : boards)
}

// The coaches and the wide cab carry one lettering sheet between them, so the game holds one
// texture for all three. Each has a quarter of it. The wide cab's white edges meet only the
// wide margins of the day coach and the blank quarter.
const QUARTERS = { observation: [0, 0], daycoach: [0, 1], widecab: [1, 1] }

/** Draw the shared sheet from the raw file of each car, and read this car's quarter of it. */
async function shareBoards(id, doc, source) {
  const quarter = QUARTERS[id]
  if (!quarter) return
  const boardsOf = (from) =>
    from
      .getRoot()
      .listTextures()
      .find((t) => t.getName() === 'Boards')
  const size = 512
  const input = await Promise.all(
    Object.entries(QUARTERS).map(async ([kind, [x, y]]) => {
      const file = join(dirname(source), `${kind}.glb`)
      const image = boardsOf(kind === id ? doc : await io.readBinary(await readFile(file)))
      if (!image) throw new Error(`${id}: ${kind}.glb has no lettering for the shared sheet`)
      const board = sharp(image.getImage()).resize({ width: size, height: size })
      return { input: await board.png().toBuffer(), left: x * size, top: y * size }
    }),
  )
  const blank = { width: 2 * size, height: 2 * size, channels: 3, background: '#131513' }
  const sheet = await sharp({ create: blank }).composite(input).removeAlpha().png().toBuffer()
  boardsOf(doc).setImage(sheet)
  for (const node of doc.getRoot().listNodes()) {
    if (!node.getName().endsWith('_Instruments_Mid')) continue
    for (const p of node.getMesh().listPrimitives()) {
      const uv = p.getAttribute('TEXCOORD_0').clone()
      p.setAttribute('TEXCOORD_0', uv.setArray(uv.getArray().map((v, i) => (v + quarter[i % 2]) / 2)))
    }
  }
}

async function encodeMaps(id, doc, detail) {
  for (const texture of doc.getRoot().listTextures()) {
    const name = texture.getName()
    const slots = doc
      .getGraph()
      .listParentEdges(texture)
      .map((edge) => edge.getName())
    const normal = slots.includes('normalTexture')
    // Relief and roughness are measurements, not colours: half size and never sRGB.
    const linear = normal || slots.includes('metallicRoughnessTexture')
    const lettering = /letter|herald|board/i.test(name)
    if (detail && lettering) throw new Error(`${id}: ${name} belongs in the base file`)
    const size = id === 'tipple' ? 512 : id === 'hopper' ? 1024 : 2048
    const full = linear || name === 'Lining' ? size / 2 : size
    const limit = lettering ? 1024 : detail ? full : full / 2
    const image = texture.getImage()
    if (!image || texture.getMimeType() !== 'image/png')
      throw new Error(`${id}: expected embedded PNG for ${name}`)
    const encoded = await encodeToKTX2(image, {
      isUASTC: normal,
      isNormalMap: normal,
      isPerceptual: !linear,
      isSetKTX2SRGBTransferFunc: !linear,
      needSupercompression: true,
      generateMipmap: true,
      qualityLevel: 255,
      imageDecoder: async (bytes) => {
        const { data, info } = await sharp(bytes)
          .resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true })
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true })
        return { data, width: info.width, height: info.height }
      },
    })
    const header = KTX.read(encoded)
    const edge = Math.max(header.pixelWidth, header.pixelHeight)
    const [format] = header.dataFormatDescriptor
    if (
      edge > limit ||
      header.levels.length !== Math.floor(Math.log2(edge)) + 1 ||
      header.supercompressionScheme !==
        (normal ? KTX.KHR_SUPERCOMPRESSION_ZSTD : KTX.KHR_SUPERCOMPRESSION_BASISLZ) ||
      format.colorModel !== (normal ? KTX.KHR_DF_MODEL_UASTC : KTX.KHR_DF_MODEL_ETC1S) ||
      format.transferFunction !== (linear ? KTX.KHR_DF_TRANSFER_LINEAR : KTX.KHR_DF_TRANSFER_SRGB)
    )
      throw new Error(
        `${id}: unexpected KTX2 dimensions, mip chain, encoding or transfer function for ${name}`,
      )
    texture.setImage(encoded).setMimeType('image/ktx2')
  }
  if (doc.getRoot().listTextures().length) doc.createExtension(KHRTextureBasisu).setRequired(true)
}

async function partition(id, doc, detail, original, source) {
  for (const node of doc.getRoot().listNodes()) {
    if (node.getMesh() && (level(node.getName()) === 'Full') !== detail) node.dispose()
  }
  bindAtlases(id, doc, detail)
  if (!detail) await shareBoards(id, doc, source)
  await doc.transform(prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }))
  prepareGeometry(id, doc)
  await doc.transform(reorder({ encoder: MeshoptEncoder }))
  assert.deepEqual(rig(doc), original, `${id}: changed pivot, parent or transform`)
  await encodeMaps(id, doc, detail)
  return squeeze(await io.writeBinary(doc))
}

export async function pack(id, source, destination) {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
  const input = await readFile(source)
  const baseDoc = await io.readBinary(input)
  const detailDoc = await io.readBinary(input)
  validateInput(id, baseDoc)
  const original = rig(baseDoc)
  const base = await partition(id, baseDoc, false, original, source)
  const detail = await partition(id, detailDoc, true, original, source)
  await mkdir(destination, { recursive: true })
  await writeFile(join(destination, `${id}.glb`), base)
  await writeFile(join(destination, `${id}-detail.glb`), detail)
  return [base, detail].map((bytes) => createHash('sha256').update(bytes).digest('hex'))
}

if (import.meta.main) {
  const { values, positionals } = parseArgs({
    options: { fixture: { type: 'boolean' }, preview: { type: 'boolean' } },
    allowPositionals: true,
  })
  if (values.fixture) {
    const { fixture } = await import('./pack-fixture.mjs')
    await fixture(pack)
  } else {
    const preview = join(root, 'output/stock/preview')
    const rawDir = join(values.preview ? preview : join(root, 'output/stock'), 'raw')
    const outDir = values.preview ? preview : join(root, 'public/stock')
    const names = positionals.length
      ? positionals
      : (await readdir(rawDir))
          .filter((f) => f.endsWith('.glb'))
          .map((f) => f.slice(0, -4))
          .sort()
    if (!names.length) throw new Error(`no raw GLBs found in ${rawDir}`)
    for (const id of names) {
      if (!/^[a-z][a-z0-9]*$/.test(id)) throw new Error(`Invalid stock id: ${id}`)
      const hashes = await pack(id, join(rawDir, `${id}.glb`), outDir)
      console.log(`${id}: ${hashes.join(' ')}`)
    }
  }
}
