import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'
import { NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import sharp from 'sharp'
import { Box3, Triangle, Vector3 } from 'three'
import { GAUGES, STOCK, type Vehicle } from '../src/rail/types.ts'
import { plateCount, SUMMER } from '../src/ui/tray-model.ts'
import { villageFootprints } from '../src/village/index.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { objects } from '../src/world/types.ts'
import { wintertal } from '../src/world/wintertal.ts'
import { legible } from '../tools/squeeze.mjs'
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
  extensionsRequired?: string[]
  nodes?: { name?: string; mesh?: number }[]
  meshes?: unknown[]
  scenes?: { nodes?: number[] }[]
  buffers?: {
    uri?: string
    byteLength?: number
    extensions?: { KHR_meshopt_compression?: { fallback?: boolean } }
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

// Only these files are models. Every other village file must be a workshop image.
const tippleFiles = ['tipple.glb', 'tipple-detail.glb']
const villageModels = [
  ...tippleFiles,
  'trackside.glb',
  'trackside-detail.glb',
  'town.glb',
  'town-detail.glb',
  'people.glb',
]
const villageImages = shelf('public/village').filter((name) => !villageModels.includes(name))

test('village images are complete WebPs with real dimensions inside the cap', () => {
  for (const name of villageImages) {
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
  const onShelf = villageImages.map((name) => name.replace(/\.webp$/, ''))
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

test('the packed tipple fits its footprint and keeps the standard siding clear at every level', async (t) => {
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const { width, depth, height } = villageFootprints.tipple
  const { clear, clearHeight } = GAUGES.standard
  const siding = new Box3(
    new Vector3(-width, -height, -clear),
    new Vector3(width, clearHeight, clear),
  )
  const points = { Full: [] as Vector3[], Mid: [] as Vector3[], Far: [] as Vector3[] }
  let total = 0
  for (const file of tippleFiles) {
    const bytes = read(`public/village/${file}`)
    total += bytes.length
    const raw = glbJson(bytes)
    assert.equal(raw.asset?.version, '2.0')
    assert.deepEqual(raw.extensionsRequired?.sort(), [
      'KHR_mesh_quantization',
      'KHR_meshopt_compression',
      'KHR_texture_basisu',
    ])
    assert.ok(raw.buffers?.every((b) => !b.uri))
    assert.equal(raw.images?.length, 1)
    assert.ok(raw.images?.every((image) => !image.uri && image.bufferView !== undefined))
    const root = (await io.readBinary(legible(bytes))).getRoot()
    const detail = file.endsWith('-detail.glb')
    const levels = detail ? (['Full'] as const) : (['Mid', 'Far'] as const)
    const [pivot] = root.getDefaultScene()?.listChildren() ?? []
    assert.equal(pivot?.getName(), 'Tipple')
    assert.ok(pivot.getMatrix().every((x, i) => x === (i % 5 === 0 ? 1 : 0)))
    assert.equal(root.listNodes().length, 1 + levels.length * 2)
    const [atlas] = root.listTextures()
    assert.equal(atlas.getMimeType(), 'image/ktx2')
    const image = atlas.getImage()
    assert.ok(image)
    const ktx = new DataView(image.buffer, image.byteOffset, image.byteLength)
    const size = detail ? 512 : 256
    assert.equal(ktx.getUint32(20, true), size)
    assert.equal(ktx.getUint32(24, true), size)
    assert.equal(ktx.getUint32(40, true), Math.log2(size) + 1)
    for (const level of levels) {
      let triangles = 0
      for (const finish of ['Satin', 'Glow']) {
        const name = `Tipple_${finish}${detail ? '' : `_${level}`}`
        const node = pivot.listChildren().find((n) => n.getName() === name)
        assert.ok(node, name)
        assert.ok(
          node.getWorldMatrix().every((x, i) => x === (i % 5 === 0 ? 1 : 0)),
          name,
        )
        const primitives = node.getMesh()?.listPrimitives()
        assert.ok(primitives && primitives.length === 1, name)
        const prim = primitives[0]
        const material = prim.getMaterial()
        assert.equal(material?.getName(), finish)
        assert.equal(material?.getBaseColorTexture(), atlas)
        if (finish === 'Glow') assert.equal(material?.getEmissiveTexture(), atlas)
        const pos = prim.getAttribute('POSITION')
        const indices = prim.getIndices()?.getArray()
        assert.ok(pos && indices && indices.length > 0 && indices.length % 3 === 0, name)
        for (const key of ['COLOR_0', 'NORMAL', 'TEXCOORD_0'])
          assert.equal(prim.getAttribute(key)?.getCount(), pos.getCount(), name)
        const vertices = Array.from({ length: pos.getCount() }, (_, i) =>
          new Vector3().fromArray(pos.getElement(i, [])),
        )
        // A diagonal can cross the opening with both ends outside it.
        const tri = new Triangle()
        for (let i = 0; i < indices.length; i += 3) {
          tri.set(vertices[indices[i]], vertices[indices[i + 1]], vertices[indices[i + 2]])
          assert.ok(tri.getArea() > 0 && !siding.intersectsTriangle(tri), `${name} triangle ${i / 3}`)
        }
        triangles += indices.length / 3
        points[level].push(...vertices)
      }
      const { min, max } = new Box3().setFromPoints(points[level])
      assert.ok(
        min.x >= -width / 2 && max.x <= width / 2 && min.z >= -depth / 2 && max.z <= depth / 2,
      )
      assert.ok(min.y < 0 && max.y <= height)
      assert.ok(triangles <= { Full: 14000, Mid: 7000, Far: 3000 }[level])
      t.diagnostic(`${file} ${bytes.length} bytes, ${level} ${triangles} triangles, 2 draws`)
    }
  }
  assert.ok(total <= 0.7 * MiB)

  // Compare directional extents on a five-degree grid, including all six
  // bounds used by stock-stats. This catches silhouette jumps at oblique views.
  const worst = { Mid: 0, Far: 0 }
  const direction = new Vector3()
  const extent = (vertices: Vector3[]) => {
    let max = -Infinity
    for (const point of vertices) max = Math.max(max, point.dot(direction))
    return max
  }
  for (let elevation = 0; elevation <= 180; elevation += 5) {
    for (let azimuth = 0; azimuth < 360; azimuth += 5) {
      direction.setFromSphericalCoords(1, (elevation * Math.PI) / 180, (azimuth * Math.PI) / 180)
      const full = extent(points.Full)
      for (const level of ['Mid', 'Far'] as const)
        worst[level] = Math.max(worst[level], Math.abs(full - extent(points[level])))
    }
  }
  t.diagnostic(`Tipple outline drift in metres, middle ${worst.Mid}, far ${worst.Far}`)
  assert.ok(worst.Mid <= 0.02 && worst.Far <= 0.1)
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
      if (buffer.extensions?.KHR_meshopt_compression?.fallback) continue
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

test('the woods ship as a base file for every device and a detail file, whole and within their caps', () => {
  assert.deepEqual(shelf('public/woodland'), ['woodland-detail.glb', 'woodland.glb'])
  for (const [name, cap, levels] of [
    ['woodland.glb', 3.2, /^(tree_middle|stone_near|stone_far|[a-z]+[12]_far)$/],
    ['woodland-detail.glb', 1.9, /^(leaves|wood)_near$/],
  ] as const) {
    const bytes = read(`public/woodland/${name}`)
    const json = glbJson(bytes)
    assert.deepEqual(json.extensionsRequired?.sort(), [
      'KHR_mesh_quantization',
      'KHR_meshopt_compression',
      'KHR_texture_basisu',
    ])
    assert.ok(json.buffers?.every((buffer) => buffer.uri === undefined))
    assert.ok(json.images?.length && json.images.every((image) => image.bufferView !== undefined))
    assert.ok(json.nodes?.length)
    for (const node of json.nodes) assert.match(node.name ?? '', levels, name)
    assert.ok(bytes.length <= cap * MiB, `${name} weighs ${(bytes.length / MiB).toFixed(2)} MiB`)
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

test('one transparent model plate per scenery tool ships in the compact PNG', async () => {
  const plates = read('public/scenery.png')
  assert.equal(plates.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(plates.toString('ascii', 12, 16), 'IHDR')
  assert.equal(plates[25], 6, 'RGBA colour is required to show the casing through the margins')
  assert.ok(plates.length <= 512 * KiB)
  const { data, info } = await sharp(plates)
    .extractChannel('alpha')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const width = 160
  const height = 120
  const margin = 4
  assert.equal(info.width, objects.length * width)
  assert.equal(info.height, height)
  assert.equal(plateCount(info.width, info.height), objects.length)
  for (const [index, kind] of objects.entries()) {
    let solid = 0
    for (let y = 0; y < height; y++) {
      const start = y * info.width + index * width
      for (let x = 0; x < width; x++) {
        const alpha = data[start + x]
        if (alpha >= 128) solid++
        if (x < margin || x >= width - margin || y < margin || y >= height - margin)
          assert.equal(alpha, 0, `${kind} bleeds into its margin at ${x},${y}`)
      }
    }
    assert.ok(solid > 100, `${kind} has no silhouette`)
  }
})

test('the summer strip pictures oak, maple and poplar in green leaf', async () => {
  const plates = read('public/scenery-summer.png')
  assert.ok(plates.length <= 64 * KiB)
  const info = await sharp(plates).metadata()
  assert.equal(info.width, SUMMER.length * 160)
  assert.equal(info.height, 120)
  assert.equal(info.channels, 4)
  for (const [index, kind] of SUMMER.entries()) {
    const { data } = await sharp(plates)
      .extract({ left: index * 160, top: 0, width: 160, height: 120 })
      .raw()
      .toBuffer({ resolveWithObject: true })
    let green = 0
    let turned = 0
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue
      if (data[i + 1] > data[i]) green++
      else turned++
    }
    assert.ok(green > turned, `${kind}: ${green} green against ${turned}`)
  }
})

test('the shared Traveller plate keeps the Alpine figure', async () => {
  // At knee height the Alpine suitcase sticks out on the right of the picture.
  // The Appalachian traveller carries his on the left. Count a patch on each
  // side so a change in edge filtering or lighting can keep the same pose.
  const width = 160
  const alpha = await sharp(read('public/scenery.png'))
    .extract({ left: objects.indexOf('traveler') * width, top: 0, width, height: 120 })
    .extractChannel('alpha')
    .raw()
    .toBuffer()
  const solid = (left: number) => {
    let count = 0
    for (let y = 70; y < 86; y++)
      for (let x = left; x < left + 10; x++) if (alpha[y * width + x] >= 128) count++
    return count
  }
  assert.ok(solid(94) > 80 && solid(56) < 40, 'expected the Alpine suitcase on the right')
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
  // The expansion's stock, scenery, woods and decoders fit under 44 MiB; the rest of the build keeps the remainder under the 46 MiB cap (plan decisions D7 and section 2.7).
  assert.ok(
    total <= 44 * MiB,
    `public assets weigh ${(total / MiB).toFixed(1)} MiB, over the 44 MiB budget`,
  )
})
