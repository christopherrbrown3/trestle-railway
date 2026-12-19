import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions'
import { reorder, simplify } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from 'meshoptimizer'
import { ktx2 } from 'ktx2-encoder/gltf-transform'
import sharp from 'sharp'

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const rawDir = resolve(root, 'output/stock/raw')
const outDir = resolve(root, 'public/stock')
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const sha = (b) => createHash('sha256').update(b).digest('hex')
const imageDecoder = async (bytes) => {
  const { data, info } = await sharp(bytes).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  return { data: new Uint8Array(data), width: info.width, height: info.height }
}

const encodeTextures = [
  ktx2({ isUASTC: false, generateMipmap: true, perceptual: true, slots: /baseColor|metallicRoughness|emissive/, qualityLevel: 255, imageDecoder }),
  ktx2({ isUASTC: true, generateMipmap: true, perceptual: false, slots: /normalTexture/, qualityLevel: 255, imageDecoder }),
]

function quantizeNormalAndColor(doc) {
  for (const primitive of doc.getRoot().listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const normal = primitive.getAttribute('NORMAL')
    if (normal && normal.getComponentType() !== 5120) {
      const values = normal.getArray()
      normal.setArray(new Int8Array(values.map((value) => Math.max(-127, Math.min(127, Math.round(value * 127))))))
        .setNormalized(true)
    }
    const color = primitive.getAttribute('COLOR_0')
    if (color && color.getComponentType() !== 5121) {
      const values = color.getArray()
      const bytes = Array.from(values, (value) => Math.max(0, Math.min(255, Math.round(value * 255))))
      color.setArray(new Uint8Array(bytes)).setNormalized(true)
    }
  }
}

async function pack(id, source = join(rawDir, `${id}.glb`), destination = outDir) {
  const detailDoc = await io.readBinary(await readFile(source))
  const baseDoc = await io.readBinary(await readFile(source))
  const triangleCount = baseDoc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
    .reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3, 0)
  const target = Math.max(1, Math.ceil(triangleCount * 0.35))
  if (triangleCount > target) await baseDoc.transform(
    simplify({ simplifier: MeshoptSimplifier, ratio: target / triangleCount, error: 0.01 }),
  )
  quantizeNormalAndColor(detailDoc)
  quantizeNormalAndColor(baseDoc)
  for (const texture of baseDoc.getRoot().listTextures()) {
    const bytes = texture.getImage()
    if (!bytes) continue
    const isNormal = baseDoc.getGraph().listParentEdges(texture)
      .some((edge) => edge.getName() === 'normalTexture')
    const limit = isNormal ? 512 : 1024
    texture.setImage(new Uint8Array(await sharp(bytes).resize({ width: limit, height: limit, fit: 'inside', withoutEnlargement: true }).png().toBuffer()))
      .setMimeType('image/png')
  }
  await detailDoc.transform(...encodeTextures, reorder({ encoder: MeshoptEncoder }))
  await baseDoc.transform(...encodeTextures, reorder({ encoder: MeshoptEncoder }))
  for (const doc of [baseDoc, detailDoc]) doc.createExtension(EXTMeshoptCompression).setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  const [base, detail] = await Promise.all([io.writeBinary(baseDoc), io.writeBinary(detailDoc)])
  await mkdir(destination, { recursive: true })
  await writeFile(join(destination, `${id}.glb`), base)
  await writeFile(join(destination, `${id}-detail.glb`), detail)
  return [sha(base), sha(detail)]
}

async function fixture() {
  const scratch = resolve(root, 'output/stock/pack-fixture')
  await mkdir(scratch, { recursive: true })
  const input = join(scratch, 'fixture.glb')
  const doc = new Document()
  const buffer = doc.createBuffer()
  const positions = new Float32Array([
    0, 0, 0, 1, 0, 0, 2, 0, 0, 3, 0, 0,
    0, 1, 0, 1, 1, 0, 2, 1, 0, 3, 1, 0,
    0, 2, 0, 1, 2, 0, 2, 2, 0, 3, 2, 0,
    0, 3, 0, 1, 3, 0, 2, 3, 0, 3, 3, 0,
  ])
  const indices = new Uint16Array([
    0, 1, 4, 1, 5, 4, 1, 2, 5, 2, 6, 5, 2, 3, 6, 3, 7, 6,
    4, 5, 8, 5, 9, 8, 5, 6, 9, 6, 10, 9, 6, 7, 10, 7, 11, 10,
    8, 9, 12, 9, 13, 12, 9, 10, 13, 10, 14, 13, 10, 11, 14, 11, 15, 14,
  ])
  const position = doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer)
  const texcoords = doc.createAccessor().setType('VEC2')
    .setArray(new Float32Array(Array(32).fill(0.5))).setBuffer(buffer)
  const normals = doc.createAccessor().setType('VEC3').setArray(new Int8Array(Array(48).fill(127)))
    .setNormalized(true).setBuffer(buffer)
  const colors = doc.createAccessor().setType('VEC4').setArray(new Uint8Array(Array(64).fill(255)))
    .setNormalized(true).setBuffer(buffer)
  const index = doc.createAccessor().setType('SCALAR').setArray(indices).setBuffer(buffer)
  const primitive = doc.createPrimitive().setAttribute('POSITION', position).setAttribute('NORMAL', normals)
    .setAttribute('COLOR_0', colors).setAttribute('TEXCOORD_0', texcoords).setIndices(index)
  const mesh = doc.createMesh('FixtureMesh').addPrimitive(primitive)
  const image = new Uint8Array(await readFile(join(root, 'public/materials/ballast.jpg')))
  const texture = doc.createTexture('fixture-color').setImage(image).setMimeType('image/jpeg')
  const material = doc.createMaterial('FixtureMaterial').setBaseColorTexture(texture)
  primitive.setMaterial(material)
  const scene = doc.createScene('FixtureScene').addChild(doc.createNode('Body').setMesh(mesh))
  doc.getRoot().setDefaultScene(scene)
  await io.writeBinary(doc).then((bytes) => writeFile(input, bytes))
  const aDir = join(scratch, 'first')
  const bDir = join(scratch, 'second')
  const a = await pack('fixture', input, aDir)
  const b = await pack('fixture', input, bDir)
  if (a.join() !== b.join()) throw new Error(`fixture output is not deterministic: ${a} != ${b}`)
  const base = await io.readBinary(await readFile(join(aDir, 'fixture.glb')))
  const detail = await io.readBinary(await readFile(join(aDir, 'fixture-detail.glb')))
  const count = (doc) => doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())
    .reduce((sum, p) => sum + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION')?.getCount() ?? 0) / 3, 0)
  if (count(base) >= count(detail)) throw new Error('base fixture must contain fewer triangles than detail')
  if (!base.getRoot().listNodes().some((node) => node.getName() === 'Body')) throw new Error('base lost Body node')
  if (!detail.getRoot().listNodes().some((node) => node.getName() === 'Body')) throw new Error('detail lost Body node')
  for (const doc of [base, detail]) for (const primitive of doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives())) {
    const accessor = primitive.getAttribute('POSITION')
    if (!accessor || accessor.getType() !== 'VEC3' || accessor.getComponentType() !== 5126)
      throw new Error('positions must remain FLOAT VEC3')
    const uv = primitive.getAttribute('TEXCOORD_0')
    if (!uv || uv.getComponentType() !== 5126) throw new Error('texture coordinates must remain FLOAT')
    for (const semantic of ['NORMAL', 'COLOR_0']) {
      const attribute = primitive.getAttribute(semantic)
      if (!attribute || attribute.getComponentType() !== (semantic === 'NORMAL' ? 5120 : 5121) || !attribute.getNormalized())
        throw new Error(`${semantic} must use normalized 8-bit components`)
    }
  }
  for (const doc of [base, detail]) {
    if (!doc.getRoot().listTextures().every((texture) => texture.getMimeType() === 'image/ktx2'))
      throw new Error('fixture texture was not encoded as KTX2')
    if (!doc.getRoot().listExtensionsUsed().some((extension) => extension.extensionName === 'KHR_texture_basisu'))
      throw new Error('fixture is missing KHR_texture_basisu')
  }
  console.log(`fixture reproducible: ${a.join(' ')}`)
}

await MeshoptEncoder.ready
if (process.argv.includes('--fixture')) {
  await fixture()
} else {
  const ids = process.argv.slice(2)
  const names = ids.length ? ids : (await readdir(rawDir)).filter((f) => f.endsWith('.glb')).map((f) => f.slice(0, -4))
  if (!names.length) throw new Error(`no raw GLBs found in ${rawDir}`)
  for (const id of names) console.log(`${id}: ${(await pack(id)).join(' ')}`)
}
