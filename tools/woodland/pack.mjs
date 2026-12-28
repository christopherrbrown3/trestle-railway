// Pack the woods for the web: meshopt geometry and KTX2 sheets, in a base file every device
// loads and a detail file for the near trees.
//
//   node tools/woodland/pack.mjs            writes public/woodland/ and prints sizes and SHA-256
//   node tools/woodland/pack.mjs --fresh    encodes every sheet again instead of reusing any
//
// The eleven pictures from Blender go onto three sheets and the plants of a level into one mesh,
// because the graphics card and the file pay for every texture and every mesh. Encoding a sheet
// takes a minute or two, so finished ones are kept in output/woodland/cache under the hash of
// their pictures and recipe.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import { Logger, NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { joinPrimitives, prune, quantize, reorder } from '@gltf-transform/functions'
import { encodeToKTX2 } from 'ktx2-encoder'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'
import sharp from 'sharp'
import { squeeze } from '../squeeze.mjs'

const root = fileURLToPath(new URL('../..', import.meta.url))
const workshop = join(root, 'output/woodland')
const shelf = join(root, 'public/woodland')
const cache = join(workshop, 'cache')

const io = new NodeIO()
  .setLogger(new Logger(Logger.Verbosity.ERROR))
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

/**
 * What lies where on each sheet, in pixels from its top left, and how well ETC1S keeps it.
 * Colour is coded so that block compression keeps its light per pixel and its hue per block
 * (tools/woodland/sheets.py), and alpha is compressed apart from the rest, so the far trees'
 * relief holds their depth there. `scale` shrinks a picture, and `wrap` lays a border of its own
 * other side round one that repeats, which keeps its smaller mipmaps clean.
 */
const WRAP = 32
const SHEETS = {
  Pictures: {
    // The largest picture the encoder takes, and every part of it is in use.
    size: [4096, 3072],
    quality: 100,
    places: {
      views: { from: 'Views', at: [0, 0] },
      boughs: { from: 'Boughs', at: [1728, 2496] },
      boughsRelief: { from: 'Boughs Relief', at: [2752, 2496] },
      canopy: { from: 'Views Canopy', at: [3776, 2496], wrap: [WRAP, WRAP] },
    },
    // The relief of each far tree goes where the views leave a gap.
    gaps: {
      poplar1: [3712, 0],
      poplar2: [3712, 704],
      hemlock1: [3072, 1856],
      hemlock2: [3392, 1856],
      sapling1: [3712, 1856],
      laurel1: [3712, 2208],
      rhododendron1: [2560, 2112],
      oak1: [0, 2496],
      oak2: [448, 2496],
      maple1: [896, 2496],
      maple2: [1312, 2496],
    },
  },
  Stone: {
    size: [2048, 1024],
    quality: 130,
    places: {
      stone: { from: 'Stone', at: [0, 0] },
      stoneRelief: { from: 'Stone Relief', at: [1024, 0] },
    },
  },
  Leaves: {
    size: [4096, 2048],
    quality: 130,
    places: {
      sprays: { from: 'Sprays', at: [0, 0] },
      spraysRelief: { from: 'Sprays Relief', at: [2048, 0], scale: 0.5 },
      bark: { from: 'Bark', at: [2048, 1024], wrap: [0, WRAP] },
      barkRelief: { from: 'Bark Relief', at: [3072, 0], scale: 0.5, wrap: [0, WRAP] },
    },
  },
}
/** The sheet that dresses each material, and the place its texture coordinates are moved to. */
const DRESS = {
  Boughs: ['Pictures', 'boughs'],
  Stone: ['Stone', 'stone'],
  Sprays: ['Leaves', 'sprays'],
  // Bark climbs its photograph many times over, which only the shader can follow.
  Bark: ['Leaves'],
}

/** Lay the pictures of a sheet out, and say where each of them ended up, as shares of the sheet. */
async function lay({ size: [wide, tall], places }) {
  const sheet = Buffer.alloc(wide * tall * 4)
  const found = {}
  for (const [name, { from, at, cut, scale = 1, wrap = [0, 0] }] of Object.entries(places)) {
    let image = sharp(join(workshop, `${from}.png`))
    if (cut) image = image.extract(cut)
    if (scale !== 1) {
      const { width } = await image.metadata()
      image = image.resize({ width: width * scale, kernel: 'lanczos3' })
    }
    const { data, info } = await image.ensureAlpha().raw().toBuffer({ resolveWithObject: true })
    const { width: w, height: h } = info
    const [left, top] = [at[0] + wrap[0], at[1] + wrap[1]]
    if (left + w + wrap[0] > wide || top + h + wrap[1] > tall) throw new Error(`${name} does not fit`)
    const within = (n, size) => ((n % size) + size) % size
    for (let y = -wrap[1]; y < h + wrap[1]; y++) {
      const row = within(y, h) * w
      // From here to where the picture begins again, a run of pixels at a time.
      for (let x = -wrap[0]; x < w + wrap[0]; ) {
        const from = within(x, w)
        const run = Math.min(w - from, w + wrap[0] - x)
        data.copy(sheet, ((top + y) * wide + left + x) * 4, (row + from) * 4, (row + from + run) * 4)
        x += run
      }
    }
    found[name] = [left / wide, top / tall, w / wide, h / tall]
  }
  return { sheet, found }
}

const LEVELS = ['leaves_near', 'wood_near', 'tree_middle', 'stone_near', 'stone_far']
/** Put the models of each level into one mesh. Its extras say where in it each of them is. */
function joinLevels(doc) {
  const [scene] = doc.getRoot().listScenes()
  for (const level of LEVELS) {
    const nodes = scene.listChildren().filter((node) => node.getName().endsWith(`_${level}`))
    if (!nodes.length) continue
    const primitives = nodes.map((node) => node.getMesh().listPrimitives()[0])
    const cuts = {}
    let start = 0
    for (const [i, node] of nodes.entries()) {
      const count = primitives[i].getIndices().getCount()
      cuts[node.getName().slice(0, -level.length - 1)] = [start, count]
      start += count
    }
    const mesh = doc.createMesh(level).addPrimitive(joinPrimitives(primitives))
    // Every mesh was packed in the same box, so they share the way back to metres.
    const [first] = nodes
    const node = doc.createNode(level).setMesh(mesh).setMatrix(first.getMatrix()).setExtras({ cuts })
    scene.addChild(node)
    for (const node of nodes) node.dispose()
  }
}

async function encode(sheet, { size: [width, height], quality }) {
  return encodeToKTX2(new Uint8Array(1), {
    isUASTC: false,
    // These sheets hold measurements, not pictures: keep them linear from end to end.
    isPerceptual: false,
    isSetKTX2SRGBTransferFunc: false,
    isNormalMap: false,
    enableDebug: false,
    needSupercompression: true,
    generateMipmap: true,
    qualityLevel: quality,
    compressionLevel: 2,
    imageDecoder: async () => ({ data: sheet, width, height }),
  })
}

/** The relief of each far tree, half the size of its views, as pictures to be laid in the gaps. */
async function reliefs(source) {
  const { width, height } = await sharp(join(workshop, 'Views.png')).metadata()
  const cuts = {}
  for (const node of (await io.readBinary(source)).getRoot().listNodes()) {
    const { frame } = node.getExtras()
    if (!frame) continue
    const name = node.getName().replace(/_far$/, '')
    const [left, top, w, h] = frame.map((share, i) => Math.round((share * (i % 2 ? height : width)) / 2))
    const at = SHEETS.Pictures.gaps[name]
    if (!at) throw new Error(`${name} has no place for its relief`)
    cuts[name] = { from: 'Views Relief', at, cut: { left, top, width: w, height: h } }
  }
  return cuts
}

/** Lay out and encode every sheet, all at once, reusing the ones already done. */
async function encodeAll(source, fresh) {
  await mkdir(cache, { recursive: true })
  const gaps = await reliefs(source)
  const done = await Promise.all(
    Object.entries(SHEETS).map(async ([label, recipe]) => {
      const places = { ...recipe.places, ...(recipe.gaps && gaps) }
      const { sheet, found } = await lay({ ...recipe, places })
      const key = createHash('sha256').update(sheet).update(JSON.stringify(recipe)).update(encode.toString())
      const path = join(cache, `${key.digest('hex').slice(0, 24)}.ktx2`)
      if (fresh || !existsSync(path)) {
        const image = await new Promise((resolve, reject) => {
          const worker = new Worker(new URL(import.meta.url), { workerData: { sheet, recipe }, stdout: true })
          worker.stdout.resume()
          worker.once('message', resolve)
          worker.once('error', reject)
        })
        await writeFile(path, image)
      }
      return [label, { image: await readFile(path), places: found }]
    }),
  )
  return Object.fromEntries(done)
}

/** Near trees. Everything else is in the base file. */
const DETAIL = /_(leaves|wood)_near$/

/** Keep the meshes of one file, dress their materials and compress the lot. */
async function part(source, detail, sheets) {
  const doc = await io.readBinary(source)
  const base = doc.getRoot()
  for (const node of base.listNodes()) if (DETAIL.test(node.getName()) !== detail) node.dispose()
  await doc.transform(prune({ keepExtras: true, keepAttributes: true, keepLeaves: true }))
  // Cards are exported folded, without an area or a normal. Theirs came along as an attribute.
  for (const primitive of base.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
    const out = primitive.getAttribute('_OUT')
    if (out) primitive.setAttribute('NORMAL', out).setAttribute('_OUT', null)
    // How far a card opens is stored to the centimetre. Finer than that only fills the file.
    const corner = primitive.getAttribute('TEXCOORD_1')
    if (corner)
      corner.setArray(Uint8Array.from(corner.getArray(), (share) => Math.round(share * 255))).setNormalized(true)
  }
  const sizes = {}
  const used = {}
  const places = {}
  for (const material of base.listMaterials()) {
    const name = material.getName()
    const [label, place] = DRESS[name]
    const { image, places: found } = sheets[label]
    used[label] ??= doc.createTexture(label).setImage(image).setMimeType('image/ktx2')
    sizes[label] = image.byteLength
    places[label] = { ...found }
    const solid = name === 'Bark' || name === 'Stone'
    material.setBaseColorTexture(used[label]).setAlphaMode(solid ? 'OPAQUE' : 'MASK').setDoubleSided(!solid)
    if (!place) continue
    const [left, top, wide, tall] = found[place]
    for (const primitive of base.listMeshes().flatMap((mesh) => mesh.listPrimitives())) {
      if (primitive.getMaterial() !== material) continue
      const uv = primitive.getAttribute('TEXCOORD_0')
      const to = uv.getArray()
      for (let i = 0; i < to.length; i += 2) {
        to[i] = left + to[i] * wide
        to[i + 1] = top + to[i + 1] * tall
      }
      uv.setArray(to)
    }
  }
  // The shaders look these up: where each picture lies on its sheet.
  for (const node of base.listNodes()) {
    const { frame, ...facts } = node.getExtras()
    if (!frame) continue
    const [left, top, wide, tall] = places.Pictures.views
    const name = node.getName().replace(/_far$/, '')
    node.setExtras({
      ...facts,
      frame: [left + frame[0] * wide, top + frame[1] * tall, frame[2] * wide, frame[3] * tall],
      relief: places.Pictures[name].slice(0, 2),
    })
    delete places.Pictures[name]
  }
  for (const scene of base.listScenes()) scene.setExtras({ ...scene.getExtras(), places })
  if (Object.keys(sizes).length) doc.createExtension(KHRTextureBasisu).setRequired(true)
  await doc.transform(
    quantize({ quantizePosition: 14, quantizeNormal: 8, quantizeTexcoord: 13, quantizeColor: 8, quantizeGeneric: 8, quantizationVolume: 'scene' }),
    reorder({ encoder: MeshoptEncoder, target: 'size' }),
    joinLevels,
    prune({ keepExtras: true, keepAttributes: true, keepLeaves: true }),
  )
  doc
    .createExtension(EXTMeshoptCompression)
    .setRequired(true)
    .setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.FILTER })
  const bytes = squeeze(await io.writeBinary(doc))
  const maps = Object.values(sizes).reduce((a, b) => a + b, 0)
  return { bytes, sizes, meshes: bytes.byteLength - maps }
}

async function main() {
  await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
  const source = await readFile(join(workshop, 'woodland.glb'))
  const sheets = await encodeAll(source, process.argv.includes('--fresh'))
  await mkdir(shelf, { recursive: true })
  let total = 0
  for (const [name, detail] of [
    ['woodland.glb', false],
    ['woodland-detail.glb', true],
  ]) {
    const { bytes, sizes, meshes } = await part(source, detail, sheets)
    await writeFile(join(shelf, name), bytes)
    total += bytes.byteLength
    const kib = (n) => `${(n / 1024).toFixed(0)} KiB`
    console.log(name, kib(bytes.byteLength), createHash('sha256').update(bytes).digest('hex'))
    console.log(`  meshes ${kib(meshes)},`, Object.entries(sizes).map(([k, n]) => `${k} ${kib(n)}`).join(', '))
  }
  console.log(`total ${(total / 1024 / 1024).toFixed(2)} MiB`)
}

if (isMainThread) await main()
else parentPort.postMessage(await encode(workerData.sheet, workerData.recipe))
