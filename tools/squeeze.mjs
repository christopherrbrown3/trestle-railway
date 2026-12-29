// Pack a finished GLB tighter without changing a vertex or a texel.
//
//   node tools/squeeze.mjs public/stock/*-detail.glb    rewrites the files in place
//
// Every packer ends with this pass, and running it again changes nothing. It does four things:
//
// - Codes the vertices again with version 1 of the meshopt codec, which holds the same integers
//   in fewer bytes. That version belongs to KHR_meshopt_compression, the successor of
//   EXT_meshopt_compression, and three.js reads both with the same decoder.
// - Keeps one copy of buffers that are the same byte for byte, such as those of equal axles.
// - Compresses the Zstandard levels of UASTC maps harder. The GPU gets the same blocks.
// - Leaves out JSON fields that hold their default.
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready])

const EXT = 'EXT_meshopt_compression'
const KHR = 'KHR_meshopt_compression'

export function readGlb(glb) {
  const bytes = Buffer.from(glb.buffer, glb.byteOffset, glb.byteLength)
  assert.equal(bytes.toString('latin1', 0, 4), 'glTF')
  const length = bytes.readUInt32LE(12)
  return { json: JSON.parse(bytes.toString('utf8', 20, 20 + length)), bin: bytes.subarray(28 + length) }
}

/** The same file under the older name, for glTF Transform, which knows only that one. */
export function legible(glb) {
  const bytes = Buffer.from(glb)
  const end = 20 + bytes.readUInt32LE(12)
  // The names are equally long, so nothing moves.
  bytes.write(bytes.toString('latin1', 20, end).replaceAll(KHR, EXT), 20, 'latin1')
  return bytes
}

/** The integers of a compressed view, before any filter turns them into floats. */
function decode({ count, byteStride, mode }, source) {
  const raw = new Uint8Array(count * byteStride)
  MeshoptDecoder.decodeGltfBuffer(raw, count, byteStride, source, mode)
  return raw
}

function vertices(view, source) {
  if (view.mode !== 'ATTRIBUTES') return source
  const raw = decode(view, source)
  const coded = MeshoptEncoder.encodeVertexBufferLevel(raw, view.count, view.byteStride, 3, 1)
  if (coded.length >= source.length) return source
  assert.deepEqual(decode(view, coded), raw)
  return coded
}

const Z = constants
/** Which of these is smallest depends on the picture. */
const EFFORTS = [
  [Z.ZSTD_btopt, 4],
  [Z.ZSTD_btultra2, 3],
  [Z.ZSTD_btultra2, 4],
  [Z.ZSTD_btultra2, 5],
]

function map(ktx) {
  // Only UASTC levels are in Zstandard frames. Basis LZ has nothing to gain.
  if (ktx.readUInt32LE(44) !== 2) return ktx
  const levels = Array.from({ length: ktx.readUInt32LE(40) }, (_, i) => {
    const [at, size] = [80 + 24 * i, 88 + 24 * i].map((o) => Number(ktx.readBigUInt64LE(o)))
    const packed = ktx.subarray(at, at + size)
    const raw = zstdDecompressSync(packed)
    let best = packed
    for (const [strategy, match] of EFFORTS) {
      const params = {
        [Z.ZSTD_c_compressionLevel]: 22,
        [Z.ZSTD_c_strategy]: strategy,
        [Z.ZSTD_c_minMatch]: match,
        [Z.ZSTD_c_windowLog]: 22,
      }
      const next = zstdCompressSync(raw, { params, pledgedSrcSize: raw.length })
      if (next.length < best.length) best = next
    }
    assert.ok(zstdDecompressSync(best).equals(raw))
    return { at, best }
  })
  // Levels follow the header, smallest first, as before.
  let end = Math.min(...levels.map((level) => level.at))
  const head = Buffer.from(ktx.subarray(0, end))
  for (let i = levels.length - 1; i >= 0; i--) {
    head.writeBigUInt64LE(BigInt(end), 80 + 24 * i)
    head.writeBigUInt64LE(BigInt(levels[i].best.length), 88 + 24 * i)
    end += levels[i].best.length
  }
  return Buffer.concat([head, ...levels.map((level) => level.best).reverse()])
}

const omit = (item, field, value) => {
  if (item[field] === value) delete item[field]
}

/** The same model in fewer bytes. */
export function squeeze(glb) {
  const { json, bin } = readGlb(glb)
  const maps = new Set(
    (json.images ?? []).filter((i) => i.mimeType === 'image/ktx2').map((i) => i.bufferView),
  )
  const parts = []
  const places = new Map()
  let end = 0
  for (const [i, view] of json.bufferViews.entries()) {
    const older = view.extensions?.[EXT]
    if (older) {
      delete view.extensions[EXT]
      view.extensions[KHR] = older
    }
    const packed = view.extensions?.[KHR] ?? view
    assert.equal(packed.buffer, 0)
    const at = packed.byteOffset ?? 0
    const source = bin.subarray(at, at + packed.byteLength)
    const bytes = Buffer.from(packed !== view ? vertices(packed, source) : maps.has(i) ? map(source) : source)
    const key = bytes.toString('latin1')
    if (!places.has(key)) {
      places.set(key, end)
      parts.push(bytes, Buffer.alloc(-bytes.length & 3))
      end += bytes.length + (-bytes.length & 3)
    }
    packed.byteOffset = places.get(key)
    packed.byteLength = bytes.length
    omit(packed, 'byteOffset', 0)
    omit(view, 'byteOffset', 0)
  }
  json.buffers[0].byteLength = end
  for (const buffer of json.buffers) {
    if (!buffer.extensions?.[EXT]) continue
    buffer.extensions = { [KHR]: buffer.extensions[EXT] }
  }
  for (const list of ['extensionsUsed', 'extensionsRequired'])
    if (json[list]) json[list] = json[list].map((name) => (name === EXT ? KHR : name))
  for (const accessor of json.accessors) {
    omit(accessor, 'normalized', false)
    omit(accessor, 'byteOffset', 0)
  }
  for (const mesh of json.meshes) for (const primitive of mesh.primitives) omit(primitive, 'mode', 4)

  return writeGlb(json, parts)
}

/** A JSON document and its four-byte aligned binary chunks. */
export function writeGlb(json, parts) {
  const end = json.buffers[0].byteLength
  const text = Buffer.from(JSON.stringify(json))
  const pad = Buffer.alloc(-text.length & 3, ' ')
  const head = Buffer.alloc(20)
  head.write('glTF', 'latin1')
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(28 + text.length + pad.length + end, 8)
  head.writeUInt32LE(text.length + pad.length, 12)
  head.write('JSON', 16, 'latin1')
  const chunk = Buffer.alloc(8)
  chunk.writeUInt32LE(end)
  chunk.write('BIN\0', 4, 'latin1')
  return Buffer.concat([head, text, pad, chunk, ...parts])
}

if (import.meta.main) {
  for (const path of process.argv.slice(2)) {
    const before = await readFile(path)
    const after = squeeze(before)
    if (!after.equals(before)) await writeFile(path, after)
    console.log(`${path}: ${before.length} to ${after.length} bytes`)
  }
}
