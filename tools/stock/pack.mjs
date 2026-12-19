import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { resolve, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Document, NodeIO } from '@gltf-transform/core'
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { ktx2 } from 'ktx2-encoder/gltf-transform'

const root = resolve(fileURLToPath(new URL('../..', import.meta.url)))
const rawDir = resolve(root, 'output/stock/raw')
const outDir = resolve(root, 'public/stock')
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
  .registerDependencies({ 'meshopt.encoder': MeshoptEncoder })
const sha = (b) => createHash('sha256').update(b).digest('hex')

async function packed(source) {
  const doc = await io.readBinary(await readFile(source))
  await doc.transform(
    ktx2({
      isUASTC: true,
      mipmaps: true,
      perceptual: true,
      pattern: /.*/,
      quality: 255,
    }),
    meshopt({ encoder: MeshoptEncoder, level: 'high', quantizePosition: 16, quantizeNormal: 8, quantizeColor: 8, quantizeTexcoord: 16 }),
  )
  return io.writeBinary(doc)
}

async function pack(id, source = join(rawDir, `${id}.glb`), destination = outDir) {
  const bytes = await packed(source)
  await mkdir(destination, { recursive: true })
  // Base and detail are separate URL targets. T12 keeps full geometry in both until
  // the asset follow-up supplies reviewed per-level reductions.
  await writeFile(join(destination, `${id}.glb`), bytes)
  await writeFile(join(destination, `${id}-detail.glb`), bytes)
  return [sha(bytes), sha(bytes)]
}

async function fixture() {
  const scratch = resolve(root, 'output/stock/pack-fixture')
  await mkdir(scratch, { recursive: true })
  const input = join(scratch, 'fixture.glb')
  const doc = new Document()
  const buffer = doc.createBuffer()
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])
  const position = doc.createAccessor().setType('VEC3').setArray(positions).setBuffer(buffer)
  const primitive = doc.createPrimitive().setAttribute('POSITION', position)
  const mesh = doc.createMesh('FixtureMesh').addPrimitive(primitive)
  const scene = doc.createScene('FixtureScene').addChild(doc.createNode('Body').setMesh(mesh))
  doc.getRoot().setDefaultScene(scene)
  await io.writeBinary(doc).then((bytes) => writeFile(input, bytes))
  const aDir = join(scratch, 'first')
  const bDir = join(scratch, 'second')
  const a = await pack('fixture', input, aDir)
  const b = await pack('fixture', input, bDir)
  if (a.join() !== b.join()) throw new Error(`fixture output is not deterministic: ${a} != ${b}`)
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
