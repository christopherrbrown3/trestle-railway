// Exercise the passenger path without Blender, external files or a display.
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'

const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

async function source() {
  const doc = new Document()
  const buffer = doc.createBuffer()
  const attribute = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer)
  async function map(name, size, background) {
    const pixels = await sharp({ create: { width: size, height: size, channels: 3, background } })
      .png()
      .toBuffer()
    return doc.createTexture(name).setImage(pixels).setMimeType('image/png')
  }
  const enamel = doc.createMaterial('Enamel')
  const satin = doc
    .createMaterial('Satin')
    .setBaseColorTexture(await map('Tinplate', 16, '#9b3423'))
    .setNormalTexture(await map('Relief', 16, '#8080ff'))
  const lining = await map('Lining', 1024, '#836a51')
  const interior = doc
    .createMaterial('Interior')
    .setBaseColorTexture(lining)
    .setEmissiveTexture(lining)
  interior.getEmissiveTextureInfo().setTexCoord(1)
  const instruments = doc.createMaterial('Instruments')
  await map('Boards', 16, '#e0bb45')

  const body = doc.createNode('Body').setTranslation([2, 0.5, -1])
  body.addChild(doc.createNode('Eye').setTranslation([1.5, 2, 0]).setRotation([0, 1, 0, 0]))
  doc
    .getRoot()
    .setDefaultScene(doc.createScene('Fixture').addChild(body).addChild(doc.createNode('EmptyTruck')))
  const position = attribute('VEC3', new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0]))
  const normal = attribute('VEC3', new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1]))
  const color = attribute(
    'VEC4',
    new Uint16Array(Array(4).fill([0, 16448, 32896, 65535]).flat()),
  ).setNormalized(true)
  const uv = attribute('VEC2', new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]))
  function add(material, suffix, triangles) {
    const name = `Body_${material.getName()}${suffix}`
    const indices = attribute('SCALAR', new Uint16Array([0, 1, 2, 0, 2, 3].slice(0, triangles * 3)))
    const p = doc
      .createPrimitive()
      .setIndices(indices)
      .setMaterial(material)
      .setAttribute('POSITION', position)
      .setAttribute('NORMAL', normal)
      .setAttribute('COLOR_0', color)
    if (material !== instruments || suffix) p.setAttribute('TEXCOORD_0', uv)
    if (material === interior) p.setAttribute('TEXCOORD_1', uv)
    body.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(p)))
  }
  for (const material of [enamel, satin, interior, instruments]) {
    add(material, '', 2)
    add(material, '_Mid', 1)
  }
  add(enamel, '_Far', 1)
  return doc
}

async function check(path, detail) {
  const doc = await io.readBinary(await readFile(path))
  const root = doc.getRoot()
  const nodes = new Map(root.listNodes().map((n) => [n.getName(), n]))
  const names = ['Enamel', 'Satin', 'Interior', 'Instruments']
  const draws = names.map((name) => 'Body_' + name + (detail ? '' : '_Mid'))
  if (!detail) draws.push('Body_Enamel_Far')
  assert.deepEqual([...nodes.keys()].sort(), ['Body', 'EmptyTruck', 'Eye', ...draws].sort())
  assert.deepEqual(nodes.get('Body').getTranslation(), [2, 0.5, -1])
  assert.equal(nodes.get('Eye').getParentNode(), nodes.get('Body'))
  assert.deepEqual(nodes.get('Eye').getTranslation(), [1.5, 2, 0])
  assert.deepEqual(nodes.get('Eye').getRotation(), [0, 1, 0, 0])
  for (const name of draws) {
    const node = nodes.get(name)
    assert.equal(node.getParentNode(), nodes.get('Body'))
    const [p] = node.getMesh().listPrimitives()
    assert.equal(p.getIndices().getCount(), detail ? 6 : 3)
    assert.equal(p.getMaterial().getName(), name.split('_')[1])
    assert.equal(p.getAttribute('POSITION').getComponentType(), 5126)
    assert.equal(p.getAttribute('POSITION').getType(), 'VEC3')
    for (const key of p.listSemantics().filter((s) => s.startsWith('TEXCOORD_')))
      assert.equal(p.getAttribute(key).getComponentType(), 5126)
    assert.equal(p.getAttribute('NORMAL').getComponentType(), 5120)
    assert(p.getAttribute('NORMAL').getNormalized())
    const colors = p.getAttribute('COLOR_0')
    assert(colors.getNormalized())
    assert.equal(colors.getComponentType(), 5121)
    assert.deepEqual([...colors.getArray().slice(0, 4)], [0, 64, 128, 255])
  }
  const slots = new Map(root.listMaterials().map((m) => [m.getName(), m]))
  assert.deepEqual([...slots.keys()], names)
  assert.equal(slots.get('Interior').getEmissiveTextureInfo().getTexCoord(), 1)
  assert.equal(slots.get('Interior').getEmissiveTexture().getName(), 'Lining')
  assert.equal(
    slots.get('Instruments').getBaseColorTexture()?.getName(),
    detail ? undefined : 'Boards',
  )
  assert.equal(
    slots.get('Instruments').getEmissiveTexture()?.getName(),
    detail ? undefined : 'Boards',
  )
  assert.equal(root.listTextures().length, detail ? 3 : 4)
  for (const texture of root.listTextures()) {
    assert.equal(texture.getMimeType(), 'image/ktx2')
    const bytes = Buffer.from(texture.getImage())
    const normal = texture.getName() === 'Relief'
    assert.equal(bytes[bytes.readUInt32LE(48) + 14], normal ? 1 : 2)
    assert.equal(bytes.readUInt32LE(44), normal ? 2 : 1)
    if (texture.getName() === 'Lining') assert.equal(bytes.readUInt32LE(20), detail ? 1024 : 512)
  }
  assert.deepEqual(
    root
      .listExtensionsRequired()
      .map((e) => e.extensionName)
      .sort(),
    ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu'],
  )
}

export async function fixture(pack) {
  const out = fileURLToPath(new URL('../../output/stock/', import.meta.url))
  await mkdir(out, { recursive: true })
  const scratch = await mkdtemp(join(out, 'pack-fixture-'))
  try {
    const doc = await source()
    const input = join(scratch, 'raw.glb')
    const save = async () => writeFile(input, await io.writeBinary(doc))
    await save()
    const run = () => pack('daycoach', input, scratch)
    const hashes = await run()
    assert.deepEqual(await run(), hashes)
    await check(join(scratch, 'daycoach.glb'), false)
    await check(join(scratch, 'daycoach-detail.glb'), true)
    const far = doc
      .getRoot()
      .listNodes()
      .find((n) => n.getName().endsWith('_Far'))
    const [primitive] = far.getMesh().listPrimitives()
    const original = primitive.getMaterial()
    const other = doc.createMaterial('Unknown')
    primitive.setMaterial(other)
    far.setName('Body_Unknown_Far')
    await save()
    await assert.rejects(run(), /unknown Far finish/)
    primitive.setMaterial(original)
    other.dispose()
    far.setName('Body_Enamel_Mid')
    await save()
    await assert.rejects(run(), /duplicate node/)
    far.setName('Body_Enamel_Full')
    await save()
    await assert.rejects(run(), /optional _Mid or _Far/)
    far.dispose()
    await save()
    await assert.rejects(run(), /missing authored Far/)
    console.log(`fixture reproducible: ${hashes.join(' ')}`)
  } finally {
    await rm(scratch, { recursive: true })
  }
}
