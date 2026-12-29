import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, recordNotices, test } from './fixture.ts'

// The Appalachian look: a board on Appalachian land opens at golden hour under its own ridge
// sky, and the next Alpine layout gets the Alps and its own light back. After dark its lamps light
// the ground. Whatever lies out of focus melts away behind the subject, and stars stay points.

test.setTimeout(240_000)

type Look = {
  name: string
  land: string
  time: number
  elevation: number
  ridges: boolean
  environment: string
}

/** What the browser-test build is showing: the layout, its hour and the sky over it. */
const look = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as {
      layout: { name: string }
      time: number
      scene: { environment: { name: string } | null }
      sky: {
        land: string
        elevation: number
        back: { material: { uniforms: { panorama?: { value: unknown } } } }
      }
    }
    return {
      name: game.layout.name,
      land: game.sky.land,
      time: game.time,
      elevation: game.sky.elevation,
      ridges: game.sky.back.material.uniforms.panorama?.value === game.scene.environment,
      environment: game.scene.environment?.name ?? '',
    }
  }) as Promise<Look>

/** A standard-gauge oval on Appalachian land with a train on it. */
function hollow(): Layout {
  const layout: Layout = {
    ...emptyLayout('Golden hour'),
    version: 2,
    land: 'appalachian',
    gauge: 'standard',
  }
  const loop = addRailTemplate(layout, 'oval')
  placeTrain(layout, loop.spawn)
  return layout
}

/** An Appalachian oval whose far straight is a viaduct over a river dug under it. */
function river(): Layout {
  const layout = hollow()
  const span = layout.network.tracks.find((t) => t.id === 'track-10')
  if (!span) throw new Error('the oval template has changed')
  span.structure = 'bridge'
  for (let z = -104; z <= -28; z += 8)
    layout.strokes.push({ x: 0, z, radius: 12, target: -3, delta: 0 })
  return layout
}

/** The river board with a company house on level ground inside the loop. */
const HOUSE = { x: 34, z: -8 }
function porch(): Layout {
  const layout = river()
  layout.strokes.push({ ...HOUSE, radius: 34, target: 6, delta: 0 })
  layout.pieces.push({ id: 'house', kind: 'camphouse', ...HOUSE, yaw: 0, scale: 1, lift: 0, seed: 3 })
  return layout
}

/**
 * Put the porch board on the table after dark and read the ground before the porch and thirteen
 * metres to the side of it, with the lamps and with them taken away. Also tells whether drawing
 * left everything in the scene as visible as before, and how far the night sky through a wide lens
 * is from the sky through a pinhole.
 */
const afterDark = (page: Page) =>
  page.evaluate(
    async ({ layout, x, z }) => {
      type Spot = { x: number; y: number; set(x: number, y: number, z: number): Spot }
      type Thing = { visible: boolean }
      const game = window.trestle.game as unknown as {
        replace(layout: Layout, reset?: boolean): Promise<boolean>
        table: { root: { children: Thing[] }; earth: { group: Thing }; village: { root: Thing } }
        setQuality(quality: string): void
        draw(dt: number): void
        closed: boolean
        time: number
        hour: number
        paused: boolean
        scene: { traverse(visit: (o: Thing) => void): void }
        sky: { setTime(time: number): void }
        rig: { update?: unknown }
        lamps: { still: unknown[] }
        film: { draw(scene: unknown, camera: unknown, focus: number, aperture: number): void }
        camera: {
          fov: number
          aspect: number
          position: Spot & { clone(): Spot & { project(camera: unknown): Spot } }
          lookAt(x: number, y: number, z: number): void
          updateProjectionMatrix(): void
          updateMatrixWorld(): void
        }
        field: { at(x: number, z: number): number }
      }
      const { camera } = game
      const canvas = document.querySelector('canvas') as HTMLCanvasElement
      const gl = canvas.getContext('webgl2') as WebGL2RenderingContext
      // The page stops drawing. Only the pictures read below are drawn, since each takes a software
      // renderer several seconds.
      game.closed = true
      await game.replace(layout, true)
      game.paused = true
      game.time = game.hour = 1.85
      game.sky.setTime(game.time)
      // Only the land and the house are drawn, because a software renderer compiles shaders slowly.
      const { root, earth, village } = game.table
      for (const part of root.children) part.visible = part === earth.group || part === village.root
      // Economy prints straight to the screen. Lamplight and the river's mirror come with Fine.
      game.setQuality('fine')
      game.rig.update = () => {
        camera.fov = 50
        camera.aspect = canvas.width / canvas.height
        camera.position.set(x + 5, 15, z + 24)
        camera.lookAt(x + 5, 6.5, z + 5)
        camera.updateProjectionMatrix()
        camera.updateMatrixWorld()
      }
      const read = async () => {
        // The test build skips a picture while the last one is still being drawn, so ask until one
        // goes through and read it before the page shows it.
        for (;;) {
          const { drawn } = canvas.dataset
          game.draw(0)
          if (canvas.dataset.drawn !== drawn) break
          await new Promise((r) => setTimeout(r, 60))
        }
        const side = 6
        const pixels = new Uint8Array(side * side * 4)
        return [x, x + 13].map((u) => {
          const at = camera.position.clone()
          at.set(u, game.field.at(u, z + 6.5), z + 6.5)
          at.project(camera)
          const left = ((at.x + 1) / 2) * canvas.width - side / 2,
            low = ((at.y + 1) / 2) * canvas.height - side / 2
          gl.readPixels(left, low, side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
          const sum = [0, 0, 0]
          for (let i = 0; i < pixels.length; i += 4)
            for (let k = 0; k < 3; k++) sum[k] += pixels[i + k]
          return sum.map((v) => v / (side * side))
        })
      }
      const shown = () => {
        const flags: boolean[] = []
        game.scene.traverse((o) => flags.push(o.visible))
        return flags.join()
      }
      const lit = await read()
      const before = shown()
      const lamps = game.lamps.still.splice(0).length
      const dark = await read()
      const kept = shown() === before
      camera.lookAt(x + 5, 75, z - 36)
      camera.updateMatrixWorld()
      // The test build may skip a picture on a software renderer. The film itself never does.
      const { draw } = Object.getPrototypeOf(game.film) as typeof game.film
      const heavens = (aperture: number) => {
        draw.call(game.film, game.scene, camera, 10, aperture)
        const pixels = new Uint8Array(canvas.width * canvas.height * 4)
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
        return pixels
      }
      const pinhole = heavens(0),
        wide = heavens(12)
      const stars = { brightest: 0, darkest: 255, off: 0 }
      for (let i = 1; i < pinhole.length; i += 4) {
        stars.brightest = Math.max(stars.brightest, pinhole[i])
        stars.darkest = Math.min(stars.darkest, pinhole[i])
        stars.off = Math.max(stars.off, Math.abs(wide[i] - pinhole[i]))
      }
      return { lit, dark, lamps, kept, stars }
    },
    { layout: porch(), ...HOUSE },
  )

/**
 * Photograph three cards that stand in for a scene: a dark post in focus, a bright wall far behind
 * it, and a small lamp just as far off beside them. Returns the lamp and the post as the lens shows
 * them, and how many draw calls the picture took here and on land without this lens.
 */
const throughTheLens = (page: Page) =>
  page.evaluate(() => {
    type Made = { position: { set(x: number, y: number, z: number): void } }
    type Make<T, A extends unknown[]> = { constructor: new (...a: A) => T }
    type Stage = { add(...things: unknown[]): void }
    const game = window.trestle.game as unknown as {
      closed: boolean
      scene: Make<Stage, []>
      camera: Make<unknown, [number, number, number, number]>
      sky: { air: { clone(): { set(x: number, y: number, z: number): unknown } }; back: unknown }
      film: {
        air?: unknown
        lamps?: unknown
        calls: number
        screen: unknown
        material: unknown
        setQuality(quality: string): void
        draw(scene: unknown, camera: unknown, focus: number, aperture: number): void
      }
    }
    const { film, sky } = game
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext
    // The page stops drawing, and the few cards leave time for a picture at full size.
    game.closed = true
    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true })
    film.setQuality('studio')
    const { width, height } = canvas
    const Mesh = (sky.back as Make<Made, [unknown, unknown]>).constructor,
      Card = (film.screen as Make<unknown, [number, number]>).constructor,
      Paint = (film.material as Make<unknown, [object]>).constructor
    const scene = new game.scene.constructor()
    const card = (w: number, h: number, x: number, z: number, tone: number) => {
      const paint = new Paint({
        vertexShader:
          'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
        fragmentShader: `void main(){ gl_FragColor=vec4(vec3(${tone.toFixed(3)}),1.); }`,
      })
      const mesh = new Mesh(new Card(w, h), paint)
      mesh.position.set(x, 0, -z)
      scene.add(mesh)
    }
    card(0.4, 9, 1.8, 10, 0.03)
    card(40, 60, 25, 60, 0.5)
    card(0.3, 0.3, -10, 50, 9)
    const camera = new game.camera.constructor(40, width / height, 0.1, 1000)
    // The test build may skip a picture on a software renderer. The film itself never does.
    const { draw } = Object.getPrototypeOf(film) as typeof film
    const take = (air: unknown) => {
      film.air = air
      film.lamps = undefined
      draw.call(film, scene, camera, 10, 20)
      return film.calls
    }
    const elsewhere = take(undefined)
    const here = take(sky.air.clone().set(500, 900, 0))
    const pixels = new Uint8Array(width * height * 4)
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    const tone = (x: number, y: number) =>
      pixels[(Math.round(y) * width + Math.round(x)) * 4 + 1] ?? -1
    // One metre across, this far from the lens, in pixels.
    const metre = (z: number) => height / 2 / Math.tan(Math.PI / 9) / z
    const middle = { x: width / 2 - 0.5, y: height / 2 - 0.5 }
    const lamp = { x: middle.x - 10 * metre(50), y: middle.y }
    const radius = (20 * height) / 950
    const inside: number[] = [],
      outside: number[] = []
    for (let y = -40; y <= 40; y++)
      for (let x = -40; x <= 40; x++) {
        const off = Math.hypot(x, y) / radius
        if (off < 0.7) inside.push(tone(lamp.x + x, lamp.y + y))
        else if (off > 1.5) outside.push(tone(lamp.x + x, lamp.y + y))
      }
    const edge = middle.x + 1.6 * metre(10)
    const across = Array.from({ length: 25 }, (_, i) => tone(edge - 12 + i, middle.y))
    return { elsewhere, here, inside, outside, across, radius }
  })

/**
 * Which views of a board draw the brisk picture, and what that print makes of two cards: a dark one
 * with a slanted edge, in focus, before a bright wall. The full print of the same cards is beside it.
 */
const brisk = (page: Page, layout: Layout) =>
  page.evaluate(async (layout) => {
    type Made = {
      position: { set(x: number, y: number, z: number): void }
      rotation: { z: number }
    }
    type Make<T, A extends unknown[]> = { constructor: new (...a: A) => T }
    const game = window.trestle.game as unknown as {
      closed: boolean
      replace(layout: unknown, reset?: boolean): Promise<boolean>
      setQuality(quality: string): void
      draw(dt: number): void
      photo(): Promise<Blob>
      rig: { view: string; inCab: boolean; update?: unknown }
      scene: Make<{ add(...things: unknown[]): void }, []>
      camera: Make<unknown, [number, number, number, number]>
      sky: {
        air: { clone(): { set(x: number, y: number, z: number): unknown } }
        back: unknown
        sun: { shadow: { mapSize: { x: number } } }
      }
      film: {
        brisk: boolean
        air?: unknown
        lamps?: unknown
        screen: unknown
        material: unknown
        target?: { width: number; height: number; samples: number }
        prints: Record<string, unknown>
        print(kind: string): unknown
        draw(scene: unknown, camera: unknown, focus: number, aperture: number): void
      }
      table: {
        weather: { frame(seconds: number, sky: unknown, lines: number, ...rest: unknown[]): void }
      }
    }
    const { film, sky, rig } = game
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext
    game.closed = true
    // Only the choice is under test here, not the pictures, which take a software renderer long.
    const real = Object.getPrototypeOf(film).draw as typeof film.draw
    film.draw = () => {}
    rig.update = () => {}
    const chosen = (quality: string, view: string, inCab = false) => {
      game.setQuality(quality)
      Object.assign(rig, { view, inCab })
      game.draw(0)
      return `${film.brisk} ${sky.sun.shadow.mapSize.x}`
    }
    // A screen this dense gives the picture the pixels it has on a laptop.
    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true })
    const alpine = chosen('auto', 'follow')
    await game.replace(layout, true)
    // Smoke and snow are as wide as the picture they are drawn in says.
    const { weather } = game.table
    const blow = weather.frame
    const smoke: boolean[] = []
    let fewer = 0
    weather.frame = (seconds, light, lines, ...rest) => {
      // Economy has no print, and draws straight onto the page.
      smoke.push(lines === (film.target?.height ?? canvas.height))
      if (lines < canvas.height) fewer++
      blow.call(weather, seconds, light, lines, ...rest)
    }
    const views = {
      alpine,
      follow: chosen('auto', 'follow'),
      cab: chosen('auto', 'follow', true),
      overview: chosen('auto', 'overview'),
      trackside: chosen('auto', 'trackside'),
      fine: chosen('fine', 'follow'),
      economy: chosen('economy', 'follow'),
      again: chosen('auto', 'follow'),
    }
    let posed = true
    film.draw = () => {
      posed = film.brisk
    }
    await game.photo()

    game.setQuality('auto')
    const Mesh = (sky.back as Make<Made, [unknown, unknown]>).constructor,
      Card = (film.screen as Make<unknown, [number, number]>).constructor,
      Paint = (film.material as Make<unknown, [object]>).constructor
    const scene = new game.scene.constructor()
    const card = (size: number, x: number, z: number, tone: number, lean = 0) => {
      const mesh = new Mesh(
        new Card(size, size),
        new Paint({
          vertexShader:
            'void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
          fragmentShader: `void main(){ gl_FragColor=vec4(vec3(${tone.toFixed(3)}),1.); }`,
        }),
      )
      mesh.position.set(x, 0, -z)
      mesh.rotation.z = lean
      scene.add(mesh)
    }
    card(20, 10, 10, 0.03, 0.12)
    card(60, 0, 10.4, 0.5)
    const camera = new game.camera.constructor(40, canvas.width / canvas.height, 0.1, 1000)
    const take = (hurry: boolean) => {
      film.brisk = hurry
      film.air = sky.air.clone().set(500, 900, 0)
      film.lamps = undefined
      real.call(film, scene, camera, 10, 0)
      const { width, height } = canvas
      const row = new Uint8Array(width * 4)
      // Where the slanted edge crosses each of many lines, count the tones between dark and bright.
      let between = 0
      let wall = 0
      let post = 0
      for (let i = 0; i < 40; i++) {
        gl.readPixels(0, Math.round(height * 0.3) + i, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row)
        wall = row[Math.round(width * 0.3) * 4 + 1]
        post = row[Math.round(width * 0.7) * 4 + 1]
        for (let x = Math.round(width * 0.3); x < width * 0.7; x++) {
          const tone = row[x * 4 + 1]
          if (tone > post + 25 && tone < wall - 25) between++
        }
      }
      return {
        wall,
        post,
        between: between / 40,
        page: width,
        scene: film.target?.width ?? width,
        samples: film.target?.samples,
        error: gl.getError(),
      }
    }
    const full = take(false),
      quick = take(true)
    // The print by day makes way for the one by lamplight.
    const prints = ['LAMPS', 'AIR'].map((kind) => {
      film.print(kind)
      return Object.keys(film.prints).filter((k) => film.prints[k])
    })
    return { views, posed, full, quick, smoke, fewer, prints }
  }, layout)

test('an Appalachian board opens at golden hour under its own sky, and Lichtensee gets the Alps back', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  // The first picture leaves no shadow programs behind that were made before its lights were counted.
  await frames(page, 4)
  const shadows = await page.evaluate(() => {
    const { film } = window.trestle.game as unknown as {
      film: { renderer: { info: { programs: { type: string; cacheKey: string }[] } } }
    }
    return film.renderer.info.programs
      .filter(({ type }) => type === 'MeshDepthMaterial')
      .map(({ cacheKey }) => cacheKey.split(','))
  })
  expect(shadows.length).toBeGreaterThan(0)
  // Places 34 to 46 of a key count the lights and their shadows.
  const apart = (key: string[]) => key.filter((_, i) => i < 34 || i > 46).join()
  expect(new Set(shadows.map(apart)).size, 'each is made once').toBe(shadows.length)
  const alpine = await look(page)
  expect(alpine).toMatchObject({ land: 'alpine', time: 0.15, ridges: false, environment: 'alps' })

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'golden.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(hollow())),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect.poll(async () => (await look(page)).name).toBe('Golden hour')
  const golden = await look(page)
  expect(golden).toMatchObject({ land: 'appalachian', time: 0.8, ridges: true })
  expect(golden.environment).not.toBe('alps')
  expect(golden.elevation).toBeGreaterThanOrEqual(8)
  expect(golden.elevation).toBeLessThanOrEqual(12)
  await frames(page, 4)

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=builtin][data-id="lichtensee"]').click()
  await expect(page.locator('#modal[open]')).toBeHidden({ timeout: 90_000 })
  await expect.poll(async () => (await look(page)).name).toBe('Lichtensee')
  expect(await look(page)).toEqual(alpine)
  await frames(page, 4)
  expect(errors).toEqual([])
})

test('out of focus a far lamp melts into an even disc, and the subject before it keeps its edge', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const { elsewhere, here, inside, outside, across, radius } = await throughTheLens(page)
  expect(here - elsewhere, 'only Appalachian land pays for the half-size pass').toBe(1)
  expect(radius, 'the disc is wide enough to judge').toBeGreaterThan(10)
  const least = Math.min(...inside),
    most = Math.max(...inside)
  expect(least, 'the lamp fills its disc').toBeGreaterThan(60)
  expect(most / least, 'and fills it evenly, with no dots').toBeLessThan(1.35)
  expect(Math.max(...outside), 'nothing is left beyond its rim').toBeLessThan(least * 0.35)
  // The wall runs up to the post and stops there. The post's own face takes no light from it.
  const wall = across.slice(0, 10),
    post = across.slice(15)
  expect(Math.min(...wall), 'the wall is as bright beside the post').toBeGreaterThan(across[0] * 0.92)
  expect(Math.max(...post), 'and nothing of it leaks over the edge').toBeLessThan(across[0] * 0.25)
  expect(errors).toEqual([])
})

test('only the following view on Auto draws a smaller scene, and its print keeps the tones and clean edges', async ({
  page,
  errors,
}) => {
  await page.setViewportSize({ width: 1680, height: 871 })
  await expect(page.locator('#loading')).toBeHidden()
  const { views, posed, full, quick, smoke, fewer, prints } = await brisk(page, hollow())
  const whole = 'false 2048'
  expect(views).toEqual({
    alpine: whole,
    follow: 'true 1024',
    cab: whole,
    overview: whole,
    trackside: whole,
    fine: whole,
    economy: 'false 1024',
    again: 'true 1024',
  })
  expect(posed, 'a photograph is drawn whole').toBe(false)
  expect(smoke.length).toBeGreaterThanOrEqual(7)
  expect(smoke, 'smoke is sized for the scene it is drawn in').not.toContain(false)
  expect(fewer, 'which has fewer lines than the page in the following view').toBe(2)
  expect(prints, 'only one print is kept').toEqual([['LAMPS'], ['AIR']])
  expect(full.scene).toBe(full.page)
  expect(quick.page / full.page).toBeLessThan(0.86)
  expect(quick.scene / full.page).toBeLessThan(0.7)
  expect(quick.samples).toBe(0)
  expect(Math.abs(quick.wall - full.wall), 'the wall has the same tone').toBeLessThanOrEqual(3)
  expect(Math.abs(quick.post - full.post), 'and so has the post').toBeLessThanOrEqual(3)
  expect(full.wall).toBeGreaterThan(full.post + 80)
  // Without smoothing a slanted edge steps from dark to bright with little between.
  expect(quick.between, 'the edge is blended').toBeGreaterThan(0.9)
  expect(quick.between, 'and still sharp').toBeLessThan(4)
  expect([full.error, quick.error]).toEqual([0, 0])
  expect(errors).toEqual([])
})

test('after dark a porch lamp lights the ground before it, and the river mirror puts back what it leaves out', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const { lit, dark, lamps, kept, stars } = await afterDark(page)
  expect(lamps, 'the bulb on the porch and the lit windows').toBeGreaterThan(3)
  const [near, far] = lit.map((tone, i) => tone.map((v, k) => v - dark[i][k]))
  expect(near[0], 'the ground before the porch is lit').toBeGreaterThan(dark[0][0] * 0.5)
  expect(near[0], 'lamplight is warm').toBeGreaterThan(near[2] * 1.4)
  expect(Math.abs(far[0]), 'thirteen metres off it stays dark').toBeLessThan(near[0] * 0.2)
  expect(kept, 'everything in the scene is as visible as before').toBe(true)
  expect(stars.brightest, 'there are stars').toBeGreaterThan(stars.darkest + 70)
  expect(stars.off, 'and a wide lens leaves them as they are').toBeLessThan(24)
  expect(errors).toEqual([])
})

test('a river board keeps its WebGL buffers and vertex arrays flat across table changes', async ({
  page,
  probe,
}) => {
  // Count every live buffer and vertex array the page creates, from before the context exists.
  await page.addInitScript(() => {
    const live = { buffers: 0, arrays: 0 }
    Object.assign(window, { live })
    const gl = WebGL2RenderingContext.prototype as unknown as Record<
      string,
      (this: WebGL2RenderingContext, ...args: unknown[]) => unknown
    >
    const count = (create: string, remove: string, key: keyof typeof live) => {
      const make = gl[create],
        drop = gl[remove]
      gl[create] = function (...args) {
        const made = make.apply(this, args)
        if (made) live[key]++
        return made
      }
      gl[remove] = function (...args) {
        if (args[0]) live[key]--
        return drop.apply(this, args)
      }
    }
    count('createBuffer', 'deleteBuffer', 'buffers')
    count('createVertexArray', 'deleteVertexArray', 'arrays')
  })
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await recordNotices(page)
  await page.goto(probe)
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  await expect(page.locator('#loading')).toBeHidden()
  type Railway = {
    layout: Layout
    replace(layout: Layout, reset?: boolean): Promise<boolean>
    scene: { traverse(visit: (o: { material?: { blending?: number } }) => void): void }
  }
  await page.evaluate(async (layout) => {
    await (window.trestle.game as unknown as Railway).replace(layout, true)
  }, river())
  await frames(page, 2)
  // An edit commits a new table over the same ground, which is what rebuilds the wet band.
  const change = async () => {
    await page.evaluate(async () => {
      const game = window.trestle.game as unknown as Railway
      await game.replace(structuredClone(game.layout))
    })
    await frames(page, 2)
  }
  const live = () => page.evaluate(() => ({ ...(window as unknown as { live: object }).live }))
  for (let i = 0; i < 2; i++) await change()
  const before = await live()
  for (let i = 0; i < 8; i++) await change()
  expect(await live()).toEqual(before)
  // The board really has a pier in the river, so the band was rebuilt every time.
  const bands = await page.evaluate(() => {
    let found = 0
    ;(window.trestle.game as unknown as Railway).scene.traverse((o) => {
      if (o.material?.blending === 4) found++
    })
    return found
  })
  expect(bands).toBe(1)
  expect(errors).toEqual([])
})
