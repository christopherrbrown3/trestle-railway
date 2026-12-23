import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, recordNotices, test } from './fixture.ts'

// The Appalachian look: a board on Appalachian land opens at golden hour under its own ridge
// sky, and the next Alpine layout gets the Alps and its own light back. After dark its lamps light
// the ground.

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
        back: { material: { uniforms: Record<string, unknown> } }
      }
    }
    return {
      name: game.layout.name,
      land: game.sky.land,
      time: game.time,
      elevation: game.sky.elevation,
      ridges: 'ridges' in game.sky.back.material.uniforms,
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
 * left everything in the scene as visible as before.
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
      return { lit, dark, lamps, kept: shown() === before }
    },
    { layout: porch(), ...HOUSE },
  )

test('an Appalachian board opens at golden hour under its own sky, and Lichtensee gets the Alps back', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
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

test('after dark a porch lamp lights the ground before it, and the river mirror puts back what it leaves out', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const { lit, dark, lamps, kept } = await afterDark(page)
  expect(lamps, 'the bulb on the porch and the lit windows').toBeGreaterThan(3)
  const [near, far] = lit.map((tone, i) => tone.map((v, k) => v - dark[i][k]))
  expect(near[0], 'the ground before the porch is lit').toBeGreaterThan(dark[0][0] * 0.5)
  expect(near[0], 'lamplight is warm').toBeGreaterThan(near[2] * 1.4)
  expect(Math.abs(far[0]), 'thirteen metres off it stays dark').toBeLessThan(near[0] * 0.2)
  expect(kept, 'everything in the scene is as visible as before').toBe(true)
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
