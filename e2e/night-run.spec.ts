import type { Page } from '@playwright/test'
import type { MeshStandardMaterial, Object3D, PerspectiveCamera } from 'three'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The Northern on a night run in the real app (plan 5.1, T8): its smoke, steam and fire draw
// from its markers, the cab reads miles an hour and psi, and nothing reports an error.

test.setTimeout(240_000)

type Night = {
  time: number
  setView(view: 'follow' | 'cab'): void
  whistle(): void
  table: {
    fleet: { cars: { kind: string; root: Object3D; body: Object3D }[] }[]
    weather: { root: Object3D; particles: { live: number; allowed: number } }
  }
}

/** Bring in an oval with the Northern and a coach on it, their lamps lit. */
async function nightSteam(page: Page, land?: Layout['land']) {
  const board: Layout = { ...emptyLayout('Night steam'), version: 2, gauge: 'standard' }
  if (land) board.land = land
  const loop = addRailTemplate(board, 'oval')
  const train = placeTrain(board, loop.spawn, {
    vehicles: ['northern', 'northerntender', 'daycoach'],
  })
  Object.assign(train, { speed: 6, throttle: 0.7, lights: true })
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'night-steam.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
}

/** The engine's fire, dials and emitters as they stand now. */
const engine = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as Night
    const [car] = game.table.fleet[0].cars
    let fire = 0
    car.root.traverse((item) => {
      const material = (item as { material?: MeshStandardMaterial }).material
      if (material?.name === 'Firebox') fire = Math.max(fire, material.emissiveIntensity)
    })
    const { root, particles } = game.table.weather
    return {
      kind: car.kind,
      fire,
      pool: !!car.body.getObjectByName('AshpanPool'),
      needle: car.body.getObjectByName('Speedometer')?.quaternion.toArray(),
      drawn: root.children.filter((cloud) => cloud.visible).map((cloud) => cloud.name),
      particles,
    }
  })

/**
 * How far the lamp in the ashpan changes any pixel, out of 255, in the view from the cab and in one
 * from beside the line, and how far a second drawing of the view from the cab does.
 */
const firelight = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as Night & {
      closed: boolean
      hour: number
      sky: { night: number; setTime(time: number): void }
      setQuality(quality: string): void
      draw(dt: number): void
      scene: unknown
      camera: PerspectiveCamera
      rig: { focus: number; blur: number; inCab: boolean }
      film: {
        lamps?: { cars: unknown[] }
        draw(scene: unknown, camera: unknown, focus: number, blur: number): void
      }
    }
    const { film, rig, camera } = game
    // The browser-test build drops pictures that follow too closely on one another.
    const real = Object.getPrototypeOf(film).draw as typeof film.draw
    game.closed = true
    game.setQuality('fine')
    // The sky eases toward the hour it is set to, by as much as each frame is long. In the dusk
    // on the way the lamp is hardly lit, so go to the end of it rather than to wherever it is now.
    game.time = game.hour = 1.85
    game.sky.setTime(game.hour)
    game.draw(0)
    const halo = game.table.fleet[0].cars[0].body.getObjectByName('AshpanGlow') as Object3D
    // Its halo is not under test here, only the light it throws.
    halo.layers.disableAll()
    const canvas = document.querySelector('canvas') as HTMLCanvasElement
    const gl = canvas.getContext('webgl2') as WebGL2RenderingContext
    const take = (lit: boolean) => {
      halo.visible = lit
      real.call(film, game.scene, camera, rig.focus, rig.blur)
      const pixels = new Uint8Array(canvas.width * canvas.height * 4)
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
      return pixels
    }
    const most = (a: Uint8Array, b: Uint8Array) =>
      a.reduce((worst, tone, i) => Math.max(worst, Math.abs(tone - b[i])), 0)
    const dark = take(false)
    const again = most(dark, take(false)),
      lit = most(dark, take(true))
    // Thirty-five metres off to the side of the engine and a little above it.
    const at = halo.getWorldPosition(camera.position.clone())
    const side = at.clone().set(1, 0, 0).transformDirection(halo.matrixWorld).setY(0).normalize()
    camera.position
      .copy(at)
      .addScaledVector(side, 35)
      .setY(at.y + 6)
    camera.near = 1
    camera.updateProjectionMatrix()
    camera.lookAt(at)
    camera.updateMatrixWorld()
    return {
      inCab: rig.inCab,
      night: game.sky.night,
      lamps: film.lamps?.cars.length ?? 0,
      again,
      lit,
      beside: most(take(false), take(true)),
    }
  })

test('the Northern runs at night with its fire, smoke and whistle, and no console errors', async ({
  page,
  errors,
}) => {
  const console: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') console.push(message.text())
  })
  await nightSteam(page)
  await frames(page, 4)
  const day = await engine(page)
  expect(day.kind).toBe('northern')
  expect(day.pool).toBe(false)

  await page.evaluate(() => {
    const game = window.trestle.game as unknown as Night
    game.time = 1.85
    game.whistle()
  })
  // The sky eases toward the hour it is set to, and the fire follows it into the dark.
  await expect.poll(async () => (await engine(page)).fire, { timeout: 60_000 }).toBeGreaterThan(2)
  const night = await engine(page)
  expect(night.fire).toBeGreaterThan(2 * day.fire)
  expect(night.pool).toBe(true)
  await expect.poll(async () => (await engine(page)).drawn, { timeout: 60_000 }).toContain('stack')
  expect(night.particles.live).toBeLessThanOrEqual(night.particles.allowed)
  expect(night.particles.allowed).toBeLessThanOrEqual(144)

  // From the engineer's seat the needle follows the speed.
  await page.evaluate(() => (window.trestle.game as unknown as Night).setView('cab'))
  await frames(page, 6)
  expect((await engine(page)).needle).not.toEqual(day.needle)
  expect(console).toEqual([])
  expect(errors).toEqual([])
})

test('the lamp in the ashpan draws no stripes on the ballast in the view from the cab', async ({
  page,
  errors,
}) => {
  // Only the Appalachian boards lay lamplight over the picture.
  await nightSteam(page, 'appalachian')
  await page.evaluate(() => (window.trestle.game as unknown as Night).setView('cab'))
  await frames(page, 6)
  const { inCab, night, lamps, again, lit, beside } = await firelight(page)
  expect(inCab).toBe(true)
  expect(night).toBe(1)
  expect(lamps).toBe(3)
  // The painted pool under the engine is all the firelight there is so near the lens.
  expect(beside, 'the lamp shows from beside the line').toBeGreaterThan(40)
  expect(lit, 'the lamp leaves the view alone').toBeLessThanOrEqual(again + 2)
  expect(errors).toEqual([])
})
