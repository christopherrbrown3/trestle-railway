// Inspect the lake from the shore and check the lifetime of the reflection target.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { withRenderer } from './renderer.mjs'

const engine = process.argv[2] ?? 'webkit'
await mkdir('output/water', { recursive: true })
await withRenderer(engine, { width: 1120, height: 700 }, async (page, version) => {
  const errors = []
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text())
  })
  const report = await page.evaluate(async () => {
    const { Film } = await import('/src/view/camera-film.ts')
    const { loadMaps } = await import('/src/view/materials.ts')
    const { initializeLayout, Railway } = await import('/src/view/railway.ts')
    const { lichtensee, emptyLayout } = await import('/src/world/lichtensee.ts')
    const canvas = document.querySelector('canvas')
    const film = new Film(canvas)
    const game = new Railway(film, await loadMaps(() => {}))
    const scene = game.scene
    const lens = game.camera
    game.time = 0.15
    const board = initializeLayout(lichtensee())
    const lake = () => scene.getObjectByProperty('isReflector', true)
    const sample = document.createElement('canvas')
    sample.width = canvas.width = 1120
    sample.height = canvas.height = 700
    const ctx = sample.getContext('2d', { willReadFrequently: true })
    const capture = (resolution) => {
      lake().material.uniforms.resolution.value = resolution
      lens.position.set(14, 3.5, 5)
      lens.lookAt(9, 2.8, 74)
      lens.fov = 50
      lens.updateProjectionMatrix()
      film.draw(scene, lens, 68, 0.6)
      ctx.drawImage(canvas, 0, 0)
      return {
        photo: sample.toDataURL('image/jpeg', 0.93),
        pixels: ctx.getImageData(0, 0, sample.width, sample.height).data,
        active: lake().material.uniforms.reflected.value,
        calls: film.calls,
      }
    }
    const compare = (a, b, start, end) => {
      let changed = 0
      for (let i = start * 4; i < end * 4; i += 4) {
        if (Math.abs(a[i + 1] - b[i + 1]) > 4) changed++
      }
      return changed
    }
    try {
      game.setQuality('studio')
      await game.replace(board, true)
      const still = capture(0)
      const reflected = capture(896)
      const size = sample.width * sample.height
      const bank = compare(still.pixels, reflected.pixels, 0, size * 0.3)
      const lakePixels = compare(still.pixels, reflected.pixels, size * 0.6, size)
      const sizes = []
      for (const level of ['auto', 'economy', 'fine', 'studio']) {
        game.setQuality(level)
        game.draw(0)
        sizes.push(lake().material.uniforms.reflected.value ? lake().getRenderTarget().width : 0)
      }
      const textures = []
      let released = 0
      for (let n = 0; n < 3; n++) {
        lake()
          .getRenderTarget()
          .addEventListener('dispose', () => released++)
        await game.replace(emptyLayout(), true)
        if (lake()) throw Error('A dry board still has a lake')
        await game.replace(board, true)
        textures.push(film.renderer.info.memory.textures)
      }
      return {
        bank,
        lakePixels,
        sizes,
        released,
        textures,
        calls: [still.calls, reflected.calls],
        images: { shore: still.photo, reflection: reflected.photo },
        active: reflected.active,
      }
    } finally {
      game.dispose()
    }
  })
  const { images, ...stats } = report
  for (const [name, data] of Object.entries(images)) {
    await writeFile(`output/water/${engine}-${name}.jpg`, Buffer.from(data.split(',')[1], 'base64'))
  }
  console.log(engine, version, stats)
  assert.deepEqual(errors, [])
  assert.equal(report.active, true, 'This check needs a floating point render target')
  assert.ok(report.lakePixels > 500, 'Reflection must change visible water pixels')
  assert.equal(report.bank, 0, 'Reflections must not tint the sky or scenery')
  assert.deepEqual(report.sizes, [0, 0, 512, 896])
  assert.ok(report.calls[1] > report.calls[0])
  assert.equal(report.released, 3)
  assert.equal(new Set(report.textures).size, 1)
})
