import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { FORMAT_1 } from '../src/library/layout.ts'
import { STOCK, type Vehicle } from '../src/rail/types.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { wintertal } from '../src/world/wintertal.ts'
import { RIG, rigNodes } from './fixtures/rig.ts'

// The asset ledger promises local files with real formats inside bounded budgets.
// Every check discovers what ships on disk, so more stock and textures stay covered.
const root = fileURLToPath(new URL('..', import.meta.url))
const KiB = 1024
const MiB = KiB * 1024

const read = (path: string) => readFileSync(join(root, path))
const text = (path: string) => read(path).toString('utf8')
const shelf = (directory: string) => readdirSync(join(root, directory)).sort()

/** A complete JPEG stream: SOI at the front, EOI at the end. */
function isJpeg(bytes: Buffer) {
  return (
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff &&
    bytes[bytes.length - 2] === 0xff &&
    bytes[bytes.length - 1] === 0xd9
  )
}

/** Width and height from the first start-of-frame segment, before any entropy data. */
function jpegSize(bytes: Buffer): [number, number] {
  let i = 2
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) {
      i += 1
      continue
    }
    const marker = bytes[i + 1]
    const framed =
      marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
    if (framed) return [bytes.readUInt16BE(i + 7), bytes.readUInt16BE(i + 5)]
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      i += 2
      continue
    }
    i += 2 + bytes.readUInt16BE(i + 2)
  }
  throw new Error('the JPEG carries no start-of-frame segment')
}

/** RIFF/WEBP container walk: exact length, whole chunks, canvas size from the image chunk. */
function webpSize(bytes: Buffer): [number, number] {
  if (bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP')
    throw new Error('not a RIFF/WEBP file')
  if (bytes.readUInt32LE(4) !== bytes.length - 8)
    throw new Error('the RIFF length does not match the file size')
  let offset = 12
  let size: [number, number] | undefined
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new Error('a WebP chunk header is truncated')
    const id = bytes.toString('ascii', offset, offset + 4)
    const length = bytes.readUInt32LE(offset + 4)
    if (offset + 8 + length > bytes.length)
      throw new Error(`the ${id} chunk runs past the end of the file`)
    if (!size) {
      if (id === 'VP8X')
        size = [1 + bytes.readUIntLE(offset + 12, 3), 1 + bytes.readUIntLE(offset + 15, 3)]
      else if (id === 'VP8 ')
        size = [bytes.readUInt16LE(offset + 14) & 0x3fff, bytes.readUInt16LE(offset + 16) & 0x3fff]
      else if (id === 'VP8L') {
        const bits = bytes.readUInt32LE(offset + 9)
        size = [1 + (bits & 0x3fff), 1 + ((bits >> 14) & 0x3fff)]
      }
    }
    offset += 8 + length + (length & 1)
  }
  if (!size) throw new Error('the WebP carries no image chunk')
  return size
}

type GlbJson = {
  asset?: { version?: string }
  nodes?: { name?: string; mesh?: number }[]
  meshes?: unknown[]
  scenes?: { nodes?: number[] }[]
  buffers?: {
    uri?: string
    byteLength?: number
    extensions?: { EXT_meshopt_compression?: { fallback?: boolean } }
  }[]
  images?: { uri?: string; bufferView?: number }[]
}

/** Read a glTF 2.0 binary: header, aligned chunk walk and the JSON document. */
function glbJson(bytes: Buffer): GlbJson {
  if (bytes.toString('ascii', 0, 4) !== 'glTF') throw new Error('not a glb file')
  if (bytes.readUInt32LE(4) !== 2) throw new Error('the glb is not version 2')
  if (bytes.readUInt32LE(8) !== bytes.length)
    throw new Error('the glb header length does not match the file size')
  if (bytes.toString('ascii', 16, 20) !== 'JSON') throw new Error('the first glb chunk is not JSON')
  const jsonLength = bytes.readUInt32LE(12)
  if (20 + jsonLength > bytes.length) throw new Error('the JSON chunk runs past the file end')
  const json = JSON.parse(bytes.toString('utf8', 20, 20 + jsonLength)) as GlbJson
  let offset = 20 + jsonLength
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) throw new Error('a glb chunk header is truncated')
    const length = bytes.readUInt32LE(offset)
    if (length % 4 !== 0 || offset + 8 + length > bytes.length)
      throw new Error('a glb chunk is misaligned or runs past the file end')
    offset += 8 + length
  }
  return json
}

function saneSize(size: [number, number], path: string) {
  const [width, height] = size
  assert.ok(
    width >= 64 && width <= 4096 && height >= 64 && height <= 4096,
    `${path} is ${width}x${height}, outside the 64-4096 px range`,
  )
}

test('material maps are complete JPEGs with real dimensions inside the cap', () => {
  for (const name of shelf('public/materials')) {
    const path = `public/materials/${name}`
    const bytes = read(path)
    assert.match(name, /\.jpg$/, `${path} is not a .jpg texture`)
    assert.ok(isJpeg(bytes), `${path} is not a complete JPEG stream`)
    saneSize(jpegSize(bytes), path)
    assert.ok(
      bytes.length <= 4 * MiB,
      `${path} weighs ${(bytes.length / MiB).toFixed(2)} MiB, over the 4 MiB cap`,
    )
  }
})

test('every material map is referenced by the renderer and nothing is orphaned', () => {
  const block = text('src/view/materials.ts').match(/const sources = \[([\s\S]*?)\] as const/)
  assert.ok(block, 'materials.ts no longer declares its source list')
  const referenced = [...block[1].matchAll(/'([a-z0-9-]+)'/g)].map((match) => match[1])
  assert.ok(referenced.length > 0, 'the renderer declares no texture sources')
  const onDisk = shelf('public/materials').map((name) => name.replace(/\.jpg$/, ''))
  assert.deepEqual(
    [...referenced].sort(),
    [...onDisk].sort(),
    'texture references and files have drifted apart',
  )
})

test('village images are complete WebPs with real dimensions inside the cap', () => {
  for (const name of shelf('public/village')) {
    const path = `public/village/${name}`
    const bytes = read(path)
    assert.match(name, /\.webp$/, `${path} is not a .webp image`)
    saneSize(webpSize(bytes), path)
    assert.ok(
      bytes.length <= MiB,
      `${path} weighs ${(bytes.length / KiB).toFixed(0)} KiB, over the 1 MiB cap`,
    )
  }
})

test('the village shelf and the workshop agree on which maps exist', () => {
  const workshop = text('src/village/workshop.ts')
  const block = workshop.match(/const period = \{([\s\S]*?)\n\}/)
  assert.ok(block, 'workshop.ts no longer declares the finish periods')
  const finishes = [...block[1].matchAll(/^\s+([a-z]+):/gm)].map((match) => match[1])
  // shadow and glow are painted from a generated falloff; metal, matt and bulb need no image.
  const painted = finishes.filter((key) => !['shadow', 'glow', 'metal', 'matt', 'bulb'].includes(key))
  // The wrap check names the atlas maps that never tile; the bump branch names relief finishes.
  const atlas = workshop.match(/!\[([^\]]+)\]\.includes\(name\)/)
  assert.ok(atlas, 'workshop.ts no longer lists its atlas maps')
  const atlases = [...atlas[1].matchAll(/'([^']+)'/g)].map((match) => match[1])
  const bumps = workshop.match(/if \(((?:key === '[a-z-]+'(?: \|\| )?)+)\) \{\s*m\.bumpMap/)
  assert.ok(bumps, 'workshop.ts no longer declares relief bump maps')
  const reliefs = [...bumps[1].matchAll(/'([a-z-]+)'/g)].map((match) => match[1])
  const required = new Set([...painted, ...atlases, ...reliefs.map((key) => `${key}-relief`)])
  const onShelf = shelf('public/village').map((name) => name.replace(/\.webp$/, ''))
  for (const name of required)
    assert.ok(onShelf.includes(name), `public/village/${name}.webp is missing`)
  for (const name of onShelf) {
    const base = name.endsWith('-relief') ? name.slice(0, -'-relief'.length) : name
    assert.ok(
      required.has(name) || painted.includes(base),
      `public/village/${name}.webp is not referenced by the workshop`,
    )
  }
})

test('stock models are embedded glTF 2.0 binaries with the pivots the renderer poses', () => {
  const models = shelf('public/stock')
  assert.ok(models.length > 0, 'public/stock holds no models')
  for (const name of models) {
    const path = `public/stock/${name}`
    const bytes = read(path)
    assert.match(name, /\.glb$/, `${path} is not a .glb model`)
    // The split-file convention of section 2.7.1: <id>.glb carries the rig and the
    // middle and far levels, <id>-detail.glb the full level. Both map to <id>.
    const kind = name.replace(/\.glb$/, '').replace(/-detail$/, '')
    assert.ok(kind in STOCK, `${path} is not a vehicle the renderer knows`)
    const json = glbJson(bytes)
    assert.equal(json.asset?.version, '2.0', `${path} is not glTF 2.0`)
    assert.ok(
      (json.scenes ?? []).length > 0 && (json.scenes?.[0]?.nodes ?? []).length > 0,
      `${path} has no scene to show`,
    )
    assert.ok((json.meshes ?? []).length > 0, `${path} has no meshes`)
    // VehicleModel in src/stock/index.ts poses exactly these pivots. The rig tables
    // in test/fixtures/rig.ts name every node of every vehicle; the rig test in
    // test/rig.test.ts reads the same tables against the built scene.
    const rig = RIG[kind as Vehicle]
    const names = new Set((json.nodes ?? []).map((node) => node.name))
    if (name.endsWith('-detail.glb')) {
      assert.ok(models.includes(`${kind}.glb`), `${path} has no base file to repeat`)
      for (const node of json.nodes ?? []) {
        if (node.mesh === undefined) continue
        const part = node.name?.split('_')[0]
        assert.ok(
          part !== undefined && rigNodes(rig).includes(part),
          `${path} mesh ${node.name} names no rig part`,
        )
      }
    } else {
      for (const node of rigNodes(rig))
        assert.ok(names.has(node), `${path} is missing the ${node} node`)
    }
    for (const buffer of json.buffers ?? []) {
      assert.equal(buffer.uri, undefined, `${path} asks for an external buffer`)
      // The packing of section 2.7.5 declares an uncompressed fallback buffer beside
      // the meshopt data. Its bytes are not in the file, so only the file's own
      // buffers are bounded by the file.
      if (buffer.extensions?.EXT_meshopt_compression?.fallback) continue
      assert.ok(
        (buffer.byteLength ?? 0) <= bytes.length,
        `${path} declares a buffer larger than the file`,
      )
    }
    for (const image of json.images ?? [])
      assert.ok(
        typeof image.bufferView === 'number' || (image.uri ?? '').startsWith('data:'),
        `${path} loads an image from outside the file`,
      )
    assert.ok(
      bytes.length <= 6 * MiB,
      `${path} weighs ${(bytes.length / MiB).toFixed(2)} MiB, over the 6 MiB cap`,
    )
  }
})

test('every shipped layout has a local model for each of its vehicles', () => {
  const models = shelf('public/stock')
  for (const layout of [lichtensee(), wintertal()]) {
    const kinds = new Set(layout.trains.flatMap((train) => train.vehicles))
    assert.ok(kinds.size > 0, `${layout.name} runs no trains`)
    for (const kind of kinds)
      assert.ok(
        models.includes(`${kind}.glb`),
        `${layout.name} drives a ${kind} but public/stock/${kind}.glb is missing`,
      )
  }
})

test('ui fonts are local variable WOFF2 files inside the cap', () => {
  const css = text('src/style.css')
  const faces = [...css.matchAll(/url\("(@fontsource-variable\/[^"]+\.woff2)"\)/g)].map(
    (match) => match[1],
  )
  assert.ok(faces.length > 0, 'style.css declares no fontsource faces')
  for (const face of faces) {
    const bytes = readFileSync(join(root, 'node_modules', face))
    assert.equal(bytes.toString('ascii', 0, 4), 'wOF2', `${face} is not a WOFF2 font`)
    assert.ok(
      bytes.length <= 512 * KiB,
      `${face} weighs ${(bytes.length / KiB).toFixed(0)} KiB, over the 512 KiB cap`,
    )
  }
  assert.match(css, /font-family: Manrope/)
  assert.match(css, /font-family: Oswald/)
})

test('one transparent model plate per scenery tool ships in the compact PNG', () => {
  const plates = read('public/scenery.png')
  assert.equal(plates.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(plates.toString('ascii', 12, 16), 'IHDR')
  // The strip holds the kinds 1.1.2 knows. The Appalachian kinds join it when K5 redraws it.
  assert.equal(plates.readUInt32BE(16), FORMAT_1.kinds.length * 160)
  assert.equal(plates.readUInt32BE(20), 120)
  assert.equal(plates[25], 6, 'RGBA colour is required to show the casing through the margins')
  assert.ok(plates.length <= 512 * KiB)
})

test('the wordmark is a real local SVG inside the cap', () => {
  assert.match(text('index.html'), /trestle\.svg/, 'index.html no longer shows the wordmark')
  const svg = read('public/trestle.svg').toString('utf8')
  assert.match(svg, /<svg[\s>]/)
  assert.match(svg, /<\/svg>/)
  assert.ok(svg.length <= 64 * KiB, 'the wordmark has grown past the 64 KiB cap')
})

test('route photographs are real JPEGs inside the cap and the layouts panel shows one', () => {
  for (const name of shelf('public/routes')) {
    const path = `public/routes/${name}`
    const bytes = read(path)
    assert.match(name, /\.jpg$/, `${path} is not a .jpg photograph`)
    assert.ok(isJpeg(bytes), `${path} is not a complete JPEG stream`)
    saneSize(jpegSize(bytes), path)
    assert.ok(
      bytes.length <= MiB,
      `${path} weighs ${(bytes.length / KiB).toFixed(0)} KiB, over the 1 MiB cap`,
    )
  }
  assert.match(
    text('src/ui/collection.ts'),
    /routes\/lichtensee\.jpg/,
    'the layouts panel no longer shows the route photograph',
  )
})

test('the local asset store stays inside the distribution budget', () => {
  let total = 0
  for (const item of readdirSync(join(root, 'public'), { recursive: true, withFileTypes: true }))
    if (item.isFile()) total += statSync(join(item.parentPath, item.name)).size
  // The expansion's stock and decoders fit under 42 MiB; the rest of the build keeps the remainder under the 46 MiB cap (plan decisions D7 and section 2.7).
  assert.ok(
    total <= 42 * MiB,
    `public assets weigh ${(total / MiB).toFixed(1)} MiB, over the 42 MiB budget`,
  )
})
