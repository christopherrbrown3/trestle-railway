// Recreate gallery images offline with the same WebGL scenes as the game.
import { mkdir, writeFile } from 'node:fs/promises'
import { withRenderer } from './renderer.mjs'

const output = 'output/covers'
await mkdir(output, { recursive: true })
await withRenderer('webkit', { width: 1360, height: 850 }, async (page, version) => {
  for (const [name, width, height] of [
    ['lichtensee', 680, 425],
    ['wintertal', 720, 448],
  ]) {
    await page.setViewportSize({ width: width * 2, height: height * 2 })
    const jpeg = await page.evaluate(
      async ({ name, width, height }) => {
        const { Film } = await import('/src/view/camera-film.ts')
        const { loadMaps } = await import('/src/view/materials.ts')
        const { initializeLayout, Railway } = await import('/src/view/railway.ts')
        const { lichtensee } = await import('/src/world/lichtensee.ts')
        const { wintertal } = await import('/src/world/wintertal.ts')
        const canvas = document.querySelector('canvas')
        const game = new Railway(new Film(canvas), await loadMaps(() => {}))
        const winter = name === 'wintertal'
        game.setQuality('studio')
        game.time = winter ? 1.15 : 0.15
        await game.replace(initializeLayout(winter ? wintertal() : lichtensee()), true)
        game.draw(0)
        const cover = document.createElement('canvas')
        cover.width = width
        cover.height = height
        const ctx = cover.getContext('2d')
        ctx.imageSmoothingQuality = 'high'
        ctx.drawImage(canvas, 0, 0, width, height)
        const data = cover.toDataURL('image/jpeg', 0.88)
        game.dispose()
        return data
      },
      { name, width, height },
    )
    const bytes = Buffer.from(jpeg.split(',')[1], 'base64')
    const file = `${output}/${name}.jpg`
    if (bytes.length < 10000 || bytes[0] !== 255 || bytes[1] !== 216)
      throw Error(`Unexpected image data for ${file}`)
    await writeFile(file, bytes)
    console.log(`WebKit ${version} • ${file}, ${width} × ${height}, ${bytes.length} bytes`)
  }
})
