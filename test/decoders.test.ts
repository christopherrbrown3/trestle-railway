import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test from 'node:test'
import { type Material, Mesh, type MeshStandardMaterial, type Object3D, type Texture } from 'three'
import { SiteKTX2Loader } from '../src/stock/decoders.ts'
import { deadline, type Level, VehicleModel } from '../src/stock/index.ts'
import { packed } from '../src/stock/loader.ts'
import { readStock, stockFile } from './fixtures/glb.ts'

// The decoders and the detail graft of plan 2.7.5 and 2.7.1: the BasisU transcoder copied from
// the pinned three, the Content-Security-Policy of D9, which files need the decoders, and how a
// car takes its full level once the detail file arrives.

const repo = join(import.meta.dirname, '..')
const basis = join(repo, 'public', 'basis')
// The copier ships as plain JavaScript, so load it without a declaration file.
const copier: string = '../scripts/basis.mjs'
const { basisFiles } = (await import(copier)) as {
  basisFiles: () => Promise<Map<string, Buffer>>
}

test('public/basis holds three’s transcoder byte for byte, its worker and its licence', async () => {
  const expected = await basisFiles()
  const modules = join(repo, 'node_modules', 'three', 'examples', 'jsm', 'libs', 'basis')
  for (const file of ['basis_transcoder.js', 'basis_transcoder.wasm'])
    assert.ok(
      readFileSync(join(basis, file)).equals(readFileSync(join(modules, file))),
      `${file} differs from three's copy; run node scripts/basis.mjs`,
    )
  for (const [file, bytes] of expected)
    assert.ok(readFileSync(join(basis, file)).equals(bytes), `${file} is stale`)
  const worker = readFileSync(join(basis, 'basis_worker.js'), 'utf8')
  // A same-origin classic worker that loads the transcoder beside it, never a blob: URL.
  assert.match(worker, /^importScripts\('basis_transcoder\.js'\)$/m)
  const code = worker.replace(/^\s*\/\/.*$/gm, '')
  assert.doesNotMatch(code, /blob:|createObjectURL|https?:\/\//)
  const license = readFileSync(join(basis, 'LICENSE.txt'), 'utf8')
  assert.match(license, /^\s+Apache License\n\s+Version 2\.0, January 2004\n/)
  assert.match(license, /END OF TERMS AND CONDITIONS/)
  assert.match(readFileSync(join(basis, 'NOTICE.txt'), 'utf8'), /Basis Universal.*Binomial LLC/s)
  assert.deepEqual(readdirSync(basis).sort(), [
    'LICENSE.txt',
    'NOTICE.txt',
    'basis_transcoder.js',
    'basis_transcoder.wasm',
    'basis_worker.js',
  ])
})

test('the page policy gains only WebAssembly and a same-origin worker (D9)', () => {
  const html = readFileSync(join(repo, 'index.html'), 'utf8')
  const policy = /<meta http-equiv="Content-Security-Policy" content="([^"]+)">/.exec(html)?.[1]
  assert.ok(policy, 'index.html sets a Content-Security-Policy')
  const directives = Object.fromEntries(
    policy.split(';').map((part) => {
      const [name, ...sources] = part.trim().split(/\s+/)
      return [name, sources]
    }),
  )
  assert.deepEqual(directives, {
    'default-src': ["'self'"],
    'base-uri': ["'none'"],
    'object-src': ["'none'"],
    'form-action': ["'self'"],
    'img-src': ["'self'", 'data:', 'blob:'],
    'style-src': ["'self'", "'unsafe-inline'"],
    'connect-src': ["'self'", 'data:', 'blob:'],
    'script-src': ["'self'", "'wasm-unsafe-eval'"],
    'worker-src': ["'self'"],
  })
  // Nothing loads from another origin.
  assert.doesNotMatch(policy, /https?:|\*/)
})

test('only packed files bring in the decoders', () => {
  const bytes = (file: string) => {
    const data = readFileSync(join(repo, 'public', file))
    return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
  }
  for (const id of ['electric', 'coach', 'diesel', 'boxcar', 'flatbed']) {
    const data = bytes(`stock/${id}.glb`)
    assert.equal(packed(data, ['KHR_meshopt_compression']), true, id)
    assert.equal(packed(data, ['KHR_texture_basisu']), false, id)
  }
  for (const id of ['northern', 'northerntender', 'daycoach', 'observation', 'widecab', 'hopper']) {
    assert.equal(packed(bytes(`stock/${id}.glb`)), true, id)
    assert.equal(packed(bytes(`stock/${id}-detail.glb`)), true, `${id}-detail`)
  }
  assert.equal(packed(bytes('village/tipple.glb')), true)
  assert.equal(packed('{"asset":{"version":"2.0"},"extensionsUsed":["KHR_texture_basisu"]}'), true)
  for (const name of ['EXT_meshopt_compression', 'KHR_meshopt_compression'])
    assert.equal(packed(`{"asset":{"version":"2.0"},"extensionsUsed":["${name}"]}`), true, name)
  assert.equal(packed('{"asset":{"version":"2.0"}}'), false)
  assert.equal(packed(new ArrayBuffer(8)), false)
})

/** Every KTX2 map the app ships, alone or inside a GLB, by the two header words that matter. */
function shippedMaps() {
  const magic = Buffer.from('ab4b5458203230bb0d0a1a0a', 'hex')
  const found: { file: string; bytes: Buffer; vkFormat: number; scheme: number }[] = []
  const root = join(repo, 'public')
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(glb|ktx2)$/.test(file)) continue
    const data = readFileSync(join(root, file))
    for (let at = data.indexOf(magic); at >= 0; at = data.indexOf(magic, at + 1)) {
      // The level index follows the 80-byte header; the maps end at the furthest level.
      const levels = Math.max(1, data.readUInt32LE(at + 40))
      let end = 0
      for (let level = 0; level < levels; level++) {
        const entry = at + 80 + level * 24
        const offset = Number(data.readBigUInt64LE(entry))
        end = Math.max(end, offset + Number(data.readBigUInt64LE(entry + 8)))
      }
      found.push({
        file,
        bytes: data.subarray(at, at + end),
        vkFormat: data.readUInt32LE(at + 12),
        scheme: data.readUInt32LE(at + 44),
      })
    }
  }
  return found
}

test('every shipped map is a Basis map, so the build can leave three’s zstddec out', () => {
  const maps = shippedMaps()
  assert.ok(maps.length > 0)
  // VK_FORMAT_UNDEFINED sends a map to the transcoder worker; anything else would need zstddec.
  for (const map of maps) assert.equal(map.vkFormat, 0, map.file)
})

test('the transcoder unpacks Zstandard maps by itself', async () => {
  const code = readFileSync(join(basis, 'basis_transcoder.js'), 'utf8')
  // Emscripten asks for Node's modules when it runs outside a browser.
  const load = new Function('require', '__dirname', `${code}\nreturn BASIS`)
  const factory = load(createRequire(import.meta.url), basis) as (module: object) => Promise<{
    initializeBasis(): void
    KTX2File: new (
      bytes: Uint8Array,
    ) => {
      startTranscoding(): boolean
      getImageTranscodedSizeInBytes(...args: number[]): number
      transcodeImage(out: Uint8Array, ...args: number[]): boolean
      close(): void
      delete(): void
    }
  }>
  const module = await factory({ wasmBinary: readFileSync(join(basis, 'basis_transcoder.wasm')) })
  module.initializeBasis()
  const map = shippedMaps().find(({ scheme }) => scheme === 2)
  assert.ok(map, 'a shipped map is Zstandard supercompressed')
  const file = new module.KTX2File(new Uint8Array(map.bytes))
  assert.ok(file.startTranscoding())
  const RGBA32 = 13
  const out = new Uint8Array(file.getImageTranscodedSizeInBytes(0, 0, 0, RGBA32))
  assert.ok(file.transcodeImage(out, 0, 0, 0, RGBA32, 0, -1, -1), map.file)
  assert.ok(out.some((value) => value !== 0))
  file.close()
  file.delete()
})

const meshes = (root: Object3D) => {
  const found: Mesh[] = []
  root.traverse((item) => {
    if (item instanceof Mesh) found.push(item)
  })
  return found
}
const shown = (model: VehicleModel) =>
  new Set(
    meshes(model.root)
      .filter((mesh) => mesh.visible)
      .map((mesh) => (/_Mid$/.test(mesh.name) ? 'middle' : /_Far$/.test(mesh.name) ? 'far' : 'full')),
  )

test('a base file draws middle for full until its detail file arrives, then the whole car switches', async () => {
  for (const id of ['northern', 'daycoach', 'widecab', 'hopper'] as const) {
    const car = new VehicleModel(id, await stockFile(`${id}.glb`))
    assert.equal(car.levelled, true)
    assert.deepEqual(car.levels(), ['middle', 'far'])
    car.setLevel('full')
    assert.equal(car.level, 'middle', `${id}: the middle level stands in`)
    assert.deepEqual([...shown(car)], ['middle'])
    car.setLevel('far')
    assert.deepEqual([...shown(car)], ['far'])
    car.setLevel('full')
    const detail = await stockFile(`${id}-detail.glb`)
    car.graft(detail)
    // The car asked for full, so it draws full as soon as the graft is done, every part at once.
    assert.equal(car.level, 'full')
    assert.deepEqual(car.levels(), ['full', 'middle', 'far'])
    assert.deepEqual([...shown(car)], ['full'])
    const full = meshes(detail).length
    assert.equal(meshes(car.root).filter((mesh) => !/_(Mid|Far)$/.test(mesh.name)).length, full)
    // Grafting again changes nothing.
    car.graft(detail)
    assert.equal(meshes(car.root).filter((mesh) => !/_(Mid|Far)$/.test(mesh.name)).length, full)
    for (const level of ['middle', 'far', 'full'] as Level[]) {
      car.setLevel(level)
      assert.deepEqual([...shown(car)], [level], `${id} at ${level}`)
    }
    car.dispose()
  }
})

test('today’s single-level stock draws its one level at every distance', async () => {
  for (const id of ['electric', 'coach', 'diesel', 'boxcar', 'flatbed'] as const) {
    const car = new VehicleModel(id, await stockFile(`${id}.glb`))
    assert.equal(car.levelled, false)
    assert.deepEqual(car.levels(), ['full'])
    for (const level of ['full', 'middle', 'far'] as Level[]) {
      car.setLevel(level)
      assert.equal(car.level, 'full')
      assert.ok(
        meshes(car.root).every((mesh) => mesh.visible),
        `${id} at ${level}`,
      )
    }
    car.dispose()
  }
})

test('every level samples the detail file’s full-size maps once it arrives', async () => {
  // Its own copies of both files, since the graft sharpens the base file's materials in place.
  const base = await readStock('daycoach.glb')
  const detail = await readStock('daycoach-detail.glb')
  const car = new VehicleModel('daycoach', base)
  const maps = (root: Object3D) => {
    const found = new Map<string, Set<Texture>>()
    for (const mesh of meshes(root)) {
      const material = mesh.material as MeshStandardMaterial
      for (const texture of [material.map, material.normalMap, material.emissiveMap])
        if (texture) found.set(texture.name, (found.get(texture.name) ?? new Set()).add(texture))
    }
    return found
  }
  const full = maps(detail)
  assert.deepEqual([...full.keys()].sort(), ['Lining', 'Relief', 'Tinplate'])
  const before = maps(car.root)
  for (const name of full.keys())
    assert.ok(![...(before.get(name) ?? [])].some((map) => full.get(name)?.has(map)), name)
  car.graft(detail)
  const after = maps(car.root)
  // Every level of the car, the middle and far meshes included, reads the same one map
  // for each atlas: the full-size copy. The lettering stays in the base file at full size.
  for (const [name, textures] of full) assert.deepEqual(after.get(name), textures, name)
  assert.equal(after.get('Boards')?.size, 1)
  // A map read through the second UV set keeps reading it: the lit interior glows through uv1.
  for (const mesh of meshes(car.root)) {
    const material = mesh.material as MeshStandardMaterial
    if (material.name !== 'Interior') continue
    assert.equal(material.map?.channel, 0, mesh.name)
    assert.equal(material.emissiveMap?.channel, 1, mesh.name)
  }
  car.dispose()
})

test('each car paints, lights and warps its own copy of every source material on every level', async () => {
  const base = await stockFile('hopper.glb')
  const detail = await stockFile('hopper-detail.glb')
  const car = new VehicleModel('hopper', base)
  const other = new VehicleModel('hopper', base)
  car.setColor('#3a2a1f')
  car.setGauge('metre')
  car.graft(detail)
  const enamel = meshes(car.root).filter((mesh) => (mesh.material as Material).name === 'Enamel')
  // The body at all three levels, each with the copy of its own file's material.
  assert.equal(enamel.length, 3)
  for (const mesh of enamel) {
    const material = mesh.material as MeshStandardMaterial
    assert.equal(material.color.getHexString(), '3a2a1f', mesh.name)
  }
  // The far body keeps its own map-free material rather than the middle level's atlas.
  const far = enamel.find((mesh) => mesh.name.endsWith('_Far'))?.material as MeshStandardMaterial
  assert.equal(far.map, null)
  // The other car's paint and warp are untouched.
  for (const mesh of meshes(other.root)) {
    const material = mesh.material as Material & { color?: { getHexString(): string } }
    if (material.name === 'Enamel') assert.notEqual(material.color?.getHexString(), '3a2a1f')
  }
  const warps = new Set(
    meshes(car.root)
      .filter((mesh) => (mesh.material as Material).name === 'Chassis')
      .map((mesh) => (mesh.material as Material).userData.gaugeWarp),
  )
  assert.equal(warps.size, 1)
  assert.equal([...warps][0].value.x, 1 / 1.435)
  car.dispose()
  other.dispose()
})

test('a level costs its visible triangles and meshes, one seating group at a time', async () => {
  const car = new VehicleModel('daycoach', await stockFile('daycoach.glb'))
  car.setPassengers(0)
  const middle = car.cost('middle')
  const all = meshes(car.root).filter((mesh) => mesh.name.endsWith('_Mid'))
  const grouped = all.filter((mesh) => mesh.parent?.name.startsWith('Passengers'))
  assert.ok(grouped.length >= 2, 'both seating groups have middle meshes')
  assert.ok(middle.calls < all.length && middle.calls > 0)
  const triangles = (list: Mesh[]) =>
    list.reduce((sum, mesh) => sum + (mesh.geometry.index?.count ?? 0) / 3, 0)
  const hidden = all.filter((mesh) => mesh.parent?.name === 'PassengersB')
  assert.equal(middle.triangles, triangles(all) - triangles(hidden))
  // Before the detail file arrives, full costs what stands in for it.
  assert.deepEqual(car.cost('full'), middle)
  car.graft(await stockFile('daycoach-detail.glb'))
  assert.ok(car.cost('full').triangles > middle.triangles * 3)
  assert.ok(car.cost('far').triangles < middle.triangles)
  car.dispose()
})

test('a stalled detail file is given up after its deadline, and a prompt one passes through', async () => {
  assert.equal(await deadline(Promise.resolve('detail'), 50, 'quick.glb'), 'detail')
  const stalled = new Promise<never>(() => {})
  await assert.rejects(deadline(stalled, 20, 'stalled.glb'), /stalled\.glb took longer than 0\.02 s/)
  await assert.rejects(deadline(Promise.reject(new Error('refused')), 50, 'x.glb'), /refused/)
})

/** A stand-in transcoder worker: it fails to load while `failing`, and otherwise answers. */
class FakeWorker extends EventTarget {
  static failing = true
  static made = 0
  private readonly broken = FakeWorker.failing
  readonly url: URL
  constructor(url: URL) {
    super()
    this.url = url
    FakeWorker.made++
    if (this.broken)
      setTimeout(() => this.dispatchEvent(Object.assign(new Event('error'), { message: 'missing' })))
  }
  postMessage(message: { type: string; id?: number }) {
    if (message.type !== 'transcode' || this.broken) return
    setTimeout(() =>
      this.dispatchEvent(
        new MessageEvent('message', { data: { type: 'transcode', id: message.id } }),
      ),
    )
  }
  terminate() {}
}

test('a transcoder worker that fails rejects its maps, and the next map starts fresh workers', async () => {
  const globals = globalThis as unknown as Record<string, unknown>
  const saved = { fetch: globals.fetch, Worker: globals.Worker, document: globals.document }
  let fetched = 0
  Object.assign(globals, {
    fetch: async (url: URL) => {
      fetched++
      assert.equal(url.href, 'http://127.0.0.1/basis/basis_transcoder.wasm')
      return new Response(new ArrayBuffer(8))
    },
    Worker: FakeWorker,
    document: { baseURI: 'http://127.0.0.1/' },
  })
  try {
    const loader = new SiteKTX2Loader().setWorkerLimit(2)
    await loader.init()
    // Two maps in flight on a worker set that never loads: both reject rather than hang.
    const maps = [1, 2].map(() => loader.workerPool.postMessage({ type: 'transcode' }))
    for (const map of maps) await assert.rejects(map, /Basis transcoder worker failed: missing/)
    // The next map starts a fresh set, which works, from the transcoder already fetched.
    FakeWorker.failing = false
    await loader.init()
    const reply = await loader.workerPool.postMessage({ type: 'transcode' })
    assert.equal(reply.data.type, 'transcode')
    assert.equal(fetched, 1)
    assert.equal(
      new URL(String((loader.workerPool.workers[0] as unknown as FakeWorker).url)).pathname,
      '/basis/basis_worker.js',
    )
  } finally {
    for (const [key, value] of Object.entries(saved))
      if (value === undefined) delete globals[key]
      else globals[key] = value
  }
})
