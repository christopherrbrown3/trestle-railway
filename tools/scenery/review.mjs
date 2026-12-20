// Private B6 bench. Load exactly one unplaced asset until K3 supplies the
// village loader and siding snap. No scene, decoder or image enters the app.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import { cpus, release } from 'node:os'
import { join } from 'node:path'
import { withRenderer } from '../../scripts/renderer.mjs'

const engine = process.argv[2] ?? 'webkit'
const baseOnly = process.argv.includes('--base')
const standin = process.argv.includes('--standin')
assert.ok(!(baseOnly && standin), 'Choose either --base or --standin')
const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
const commit = git('rev-parse', 'HEAD')
const label = standin ? 'standin' : baseOnly ? 'base' : 'tipple'
const out = join('output/review/b6', commit.slice(0, 7), engine, label)
const viewport = baseOnly ? { width: 844, height: 390 } : { width: 1600, height: 1000 }
const distance = 18 / (1.6 * Math.tan(Math.PI / 9))
const hero = [
  [distance / 2, 1.7, distance * Math.cos(Math.PI / 6)],
  [0, 8.1, 0],
]
const close = [
  [0, 1.7, 10],
  [0, 3, 0],
]
const shots = [
  ['hero', ...hero],
  ['close', ...close],
  ['dusk', ...close, 40, 1.85],
  ['cab', [10, 3.8, 0], [-1, 4.95, 0], 57],
  ['back', [-15, 14, -26], [0, 8.5, 0]],
  ['gallery', [9, 14, 16], [0, 12, 3.7], 34],
  ['high', [18, 25, 19], [0, 9, 0]],
  ['winding', [2.45, 1.9, 7], [0, 2.04, 4.12], 33],
  ['portal', [-18, 2.4, 2.7], [0, 6.9, 0], 52],
  ['hoppers', [5.4, 2.4, 1.7], [2.775, 6.6, 0], 52],
  ['working', [19, 6, 21], [0, 8.6, 0], 40, 0.8, true],
  ['night', [19, 6, 21], [0, 8.6, 0], 40, 1.85, true],
]
const requests = []
const errors = []
const record = []
await mkdir(out, { recursive: true })
await withRenderer(engine, viewport, async (page, version) => {
  page.on('request', (req) => {
    const url = new URL(req.url())
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      if (url.origin !== new URL(page.url()).origin) errors.push('Off-site request ' + url.origin)
      requests.push(url.pathname)
    }
  })
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  await page.evaluate(
    async ({ baseOnly, standin }) => {
      const { Film } = await import('/src/view/camera-film.ts')
      const { loadMaps } = await import('/src/view/materials.ts')
      const { Railway } = await import('/src/view/railway.ts')
      const { laurelgap } = await import('/src/world/laurelgap.ts')
      const { GAUGES } = await import('/src/rail/types.ts')
      const T = await import('/node_modules/three/build/three.module.js')
      const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js')
      const { KTX2Loader } = await import('/node_modules/three/examples/jsm/loaders/KTX2Loader.js')
      const { MeshoptDecoder } = await import(
        '/node_modules/three/examples/jsm/libs/meshopt_decoder.module.js'
      )
      const canvas = document.querySelector('canvas')
      const game = new Railway(new Film(canvas), await loadMaps(() => {}))
      game.setQuality(baseOnly ? 'economy' : 'studio')
      const bench = laurelgap()
      if (standin)
        bench.pieces.push({
          id: 'standin',
          kind: 'tipple',
          x: 0,
          z: 0,
          yaw: 0,
          scale: 1,
          seed: 1,
          lift: 0,
        })
      await game.replace(bench, true)
      game.paused = true
      const ground = game.field.at(0, 0)
      const ktx = new KTX2Loader()
        .setTranscoderPath('/node_modules/three/examples/jsm/libs/basis/')
        .detectSupport(game.film.renderer)
      const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setKTX2Loader(ktx)
      const mill = new T.Group()
      mill.position.y = ground
      game.scene.add(mill)
      if (!standin) {
        const base = await loader.loadAsync('/village/tipple.glb')
        mill.add(base.scene)
        if (!baseOnly) {
          const detail = await loader.loadAsync('/village/tipple-detail.glb')
          mill.add(detail.scene)
        }
      }
      // Scale check only. The test rail and B5 hopper sit on a separate,
      // unsaved group, clear of the fixed cameras and the stock loading path.
      const siding = new T.Group()
      if (!baseOnly && !standin) {
        const { scene } = await loader.loadAsync('/stock/hopper.glb')
        scene.traverse((node) => {
          if (node.isMesh) {
            node.visible = node.name.endsWith('_Mid')
            node.castShadow = node.receiveShadow = true
          }
        })
        siding.add(scene)
        const track = (y, z, w, h, d, color) => {
          const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshStandardMaterial({ color }))
          mesh.position.set(0, y, z)
          mesh.castShadow = mesh.receiveShadow = true
          siding.add(mesh)
          return mesh
        }
        const profile = GAUGES.standard
        for (const d of [-1, 1])
          track(-0.075, (d * (profile.gauge + 0.07)) / 2, 72, 0.15, 0.07, 0x897661)
        for (let x = -36; x <= 36; x += profile.tieSpacing)
          track(-0.23, 0, 0.23, 0.16, profile.tie, 0x584639).position.x = x
        game.scene.add(siding)
      }
      window.bench = { game, ground, mill, siding, canvas, T, ktx }
    },
    { baseOnly, standin },
  )

  for (const level of standin ? ['T1'] : baseOnly ? ['Mid', 'Far'] : ['Full', 'Mid', 'Far']) {
    for (const [camera, eye, look, fov = 40, time = 0.8, working = false] of shots) {
      if (
        ((standin || baseOnly) && working) ||
        (level === 'Far' && camera !== 'hero') ||
        (level === 'Mid' && !['hero', 'close', 'cab', 'gallery', 'dusk'].includes(camera))
      )
        continue
      const shot = { level, camera, eye, look, fov, time, working }
      const result = await page.evaluate(({ level, eye, look, fov, time, working }) => {
        const { game, ground, mill, siding, canvas, T } = window.bench
        const cam = game.camera
        const lift = working ? 0.31 : 0
        const point = ([x, y, z]) => new T.Vector3(x, y + ground + lift, z)
        mill.position.y = ground + lift
        siding.position.y = ground + lift
        siding.visible = working
        game.time = game.hour = time
        game.sky.setTime(time)
        let calls = 0,
          triangles = 0,
          mips = 0
        mill.traverse((mesh) => {
          if (!mesh.isMesh) return
          const suffix = mesh.name.split('_')[2] ?? 'Full'
          mesh.visible = suffix === level
          mesh.castShadow = mesh.receiveShadow = true
          if (!mesh.visible) return
          if (mesh.material.name === 'Glow') mesh.material.emissiveIntensity = time > 1 ? 27 : 0
          if (mesh.material.map) mips = mesh.material.map.mipmaps.length
          calls++
          triangles += mesh.geometry.index.count / 3
        })
        game.draw(0)
        cam.fov = fov
        cam.aspect = game.film.width / game.film.height
        cam.position.copy(point(eye))
        cam.lookAt(point(look))
        cam.updateProjectionMatrix()
        cam.updateMatrixWorld()
        const distance = cam.position.distanceTo(point(look))
        game.sky.frame(point(look), distance)
        for (let i = 0; i < 2; i++) game.film.draw(game.scene, cam, distance, 5.4)
        return { data: canvas.toDataURL('image/jpeg', 0.9), calls, triangles, mips }
      }, shot)
      const { data, ...stats } = result
      if (!standin) {
        assert.ok(
          stats.calls > 0 && stats.calls <= 8 && stats.triangles > 0 && stats.triangles <= 14000,
        )
        assert.equal(stats.mips, level === 'Full' ? 10 : 9)
      }
      const file = level + '-' + camera + '.jpg'
      await writeFile(join(out, file), Buffer.from(data.split(',')[1], 'base64'))
      record.push({ file, ...shot, ...stats })
      console.log(version, file, stats)
    }
  }
  await page.evaluate(() => window.bench.ktx.dispose())
  assert.deepEqual(errors, [])
  if (baseOnly)
    assert.deepEqual(
      requests.filter((u) => u.endsWith('.glb')),
      ['/village/tipple.glb'],
    )
  await writeFile(
    join(out, 'shots.json'),
    JSON.stringify(
      {
        commit,
        dirty: !!git('status', '--porcelain'),
        engine,
        version,
        cpu: cpus()[0].model,
        darwin: release(),
        viewport,
        quality: baseOnly ? 'economy' : 'studio',
        assetRequests: requests.filter((url) => url.endsWith('.glb')),
        record,
      },
      null,
      2,
    ),
  )
})
