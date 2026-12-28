import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { Accessor, Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { Mesh } from 'three'
import { MeshoptDecoder as Shipped } from 'three/addons/libs/meshopt_decoder.module.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { packed } from '../src/stock/loader.ts'
import { legible, squeeze } from '../tools/squeeze.mjs'

const shelf = join(import.meta.dirname, '../public')
const cut = (bytes: Uint8Array) =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer

test('every packed model ships as tight as it goes', () => {
  let count = 0
  for (const folder of ['scenery', 'stock', 'village', 'woodland'])
    for (const name of readdirSync(join(shelf, folder)).filter((f) => f.endsWith('.glb'))) {
      const bytes = readFileSync(join(shelf, folder, name))
      if (!packed(cut(bytes))) continue
      count++
      // Another release of Node may bring a slightly different Zstandard, so allow a few bytes.
      assert.ok(
        squeeze(bytes).length > bytes.length * 0.998,
        `${folder}/${name}: run node tools/squeeze.mjs on it`,
      )
      assert.ok(!bytes.includes('EXT_meshopt_compression'))
    }
  assert.equal(count, 26)
})

test('squeezing keeps every number and stores equal axles once', async () => {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
  const doc = new Document()
  const buffer = doc.createBuffer()
  const scene = doc.createScene()
  const ring = Array.from({ length: 600 }, (_, i) => [
    Math.cos(i / 9),
    Math.sin(i / 9),
    i / 400,
  ]).flat()
  const faces = Uint16Array.from({ length: 1794 }, (_, i) => Math.floor(i / 3) + (i % 3))
  for (const name of ['FrontAxle', 'RearAxle']) {
    const accessor = (
      array: Float32Array<ArrayBuffer> | Uint16Array<ArrayBuffer>,
      type: 'VEC3' | 'SCALAR',
    ) => doc.createAccessor().setType(Accessor.Type[type]).setArray(array).setBuffer(buffer)
    const primitive = doc
      .createPrimitive()
      .setIndices(accessor(faces.slice(), 'SCALAR'))
      .setAttribute('POSITION', accessor(Float32Array.from(ring), 'VEC3'))
    scene.addChild(doc.createNode(name).setMesh(doc.createMesh(name).addPrimitive(primitive)))
  }
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  const before = await io.writeBinary(doc)
  const after = squeeze(before)
  assert.ok(after.length < before.length * 0.7, `${before.length} to ${after.length}`)
  assert.ok(squeeze(after).equals(after))
  const numbers = async (bytes: Uint8Array) => {
    const { scene } = await new GLTFLoader().setMeshoptDecoder(Shipped).parseAsync(cut(bytes), '')
    return scene.children.map((item) => {
      assert.ok(item instanceof Mesh)
      const { attributes, index } = item.geometry
      return [item.name, [...attributes.position.array], [...(index?.array ?? [])]]
    })
  }
  const expected = await numbers(before)
  assert.equal(expected.length, 2)
  assert.deepEqual(await numbers(after), expected)
  // glTF Transform reads it under the older name.
  assert.equal((await io.readBinary(legible(after))).getRoot().listMeshes().length, 2)
})
