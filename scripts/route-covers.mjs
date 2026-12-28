// Recreate gallery images offline with the same WebGL scenes as the game.
import { mkdir, writeFile } from 'node:fs/promises'
import { withRenderer } from './renderer.mjs'

const output = 'output/covers'
await mkdir(output, { recursive: true })
await withRenderer('webkit', { width: 1360, height: 850 }, async (page, version) => {
  for (const [name, width, height, lens] of [
    ['lichtensee', 680, 425],
    ['wintertal', 720, 448],
    // Follow, turned and lowered a little, so the viaduct leads in from the ridges with the engine
    // on it above the card's title. Radians and metres.
    ['laurelgap', 720, 448, { bearing: 2.25, elevation: 0.17, distance: 46 }],
  ]) {
    await page.setViewportSize({ width: width * 2, height: height * 2 })
    const jpeg = await page.evaluate(
      async ({ name, width, height, lens }) => {
        const { Film } = await import('/src/view/camera-film.ts')
        const { loadMaps } = await import('/src/view/materials.ts')
        const { initializeLayout, Railway } = await import('/src/view/railway.ts')
        const { lichtensee } = await import('/src/world/lichtensee.ts')
        const { wintertal } = await import('/src/world/wintertal.ts')
        const canvas = document.querySelector('canvas')
        const game = new Railway(new Film(canvas), await loadMaps(() => {}))
        const { laurelgap } = await import('/src/world/laurelgap.ts')
        const [make, hour] = {
          lichtensee: [lichtensee, 0.15],
          wintertal: [wintertal, 1.15],
          laurelgap: [laurelgap, 0.8],
        }[name]
        game.setQuality('studio')
        game.time = hour
        await game.replace(initializeLayout(make()), true)
        if (lens) {
          // The trains stay where they open while the lens moves and the near stock and woods load.
          game.paused = true
          Object.assign(game.rig, lens)
          const cars = game.table.fleet.flatMap((stock) => stock.cars)
          const whole = () =>
            cars.every((car) => !car.levelled || car.levels().includes('full')) &&
            game.table.woods.whole()
          for (let i = 0; i < 30 || !whole(); i++) {
            if (i > 1200) throw Error(`The close detail of ${name} did not load`)
            game.draw(0.1)
            await new Promise((resolve) => setTimeout(resolve, 15))
          }
          await game.table.village.settled()
        }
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
      { name, width, height, lens },
    )
    const bytes = Buffer.from(jpeg.split(',')[1], 'base64')
    const file = `${output}/${name}.jpg`
    if (bytes.length < 10000 || bytes[0] !== 255 || bytes[1] !== 216)
      throw Error(`Unexpected image data for ${file}`)
    await writeFile(file, bytes)
    console.log(`WebKit ${version} • ${file}, ${width} × ${height}, ${bytes.length} bytes`)
  }
})
