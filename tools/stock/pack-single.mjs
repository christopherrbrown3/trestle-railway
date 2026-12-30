// The five single-level Blender exports. Keep the PNGs, every attribute and the
// exact index sequence. Even a cyclic rotation of a triangle can change a pixel.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import { readGlb, squeeze, writeGlb } from '../squeeze.mjs'

const KHR = 'KHR_meshopt_compression'

export function packSingle(bytes) {
  const { json, bin } = readGlb(bytes)
  assert.equal(json.buffers.length, 1)
  assert.equal(json.extensionsUsed, undefined)
  const parts = [bin]
  let end = bin.length
  // Blender writes each attribute and each index sequence in its own view.
  const seen = new Set()
  for (const { bufferView, count, byteOffset = 0 } of json.accessors) {
    const view = json.bufferViews[bufferView]
    assert.ok(!seen.has(bufferView) && !view.byteStride && !byteOffset)
    seen.add(bufferView)
    assert.ok(view.target === 34962 || view.target === 34963)
    const at = view.byteOffset ?? 0
    const source = bin.subarray(at, at + view.byteLength)
    const byteStride = view.byteLength / count
    const mode = view.target === 34963 ? 'INDICES' : 'ATTRIBUTES'
    const packed = MeshoptEncoder.encodeGltfBuffer(source, count, byteStride, mode, 1)
    // Leave tiny views alone when the extension header would cost more than it saves.
    if (packed.length + 140 >= source.length) continue
    const check = new Uint8Array(source.length)
    MeshoptDecoder.decodeGltfBuffer(check, count, byteStride, packed, mode)
    assert.ok(source.equals(check))
    view.buffer = 1
    view.extensions = {
      [KHR]: { buffer: 0, byteOffset: end, byteLength: packed.length, byteStride, count, mode },
    }
    parts.push(packed, Buffer.alloc(-packed.length & 3))
    end += packed.length + (-packed.length & 3)
  }
  json.buffers.push({ byteLength: bin.length, extensions: { [KHR]: { fallback: true } } })
  json.buffers[0].byteLength = end
  json.extensionsUsed = json.extensionsRequired = [KHR]
  // Squeeze copies only the referenced bytes and coalesces identical views.
  return squeeze(writeGlb(json, parts))
}

if (import.meta.main) {
  const ids = ['electric', 'coach', 'diesel', 'boxcar', 'flatbed']
  const requested = process.argv.slice(2)
  for (const id of requested.length ? requested : ids) {
    assert.ok(ids.includes(id), `Not single-level stock: ${id}`)
    const before = await readFile(new URL(`../../output/stock/single/${id}.glb`, import.meta.url))
    const after = packSingle(before)
    assert.ok(after.length < before.length)
    await writeFile(new URL(`../../public/stock/${id}.glb`, import.meta.url), after)
    console.log(`${id}: ${before.length} to ${after.length} bytes`)
  }
}
