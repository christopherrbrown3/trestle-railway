import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, recordNotices, test } from './fixture.ts'

// The Appalachian look: a board on Appalachian land opens at golden hour under its own ridge
// sky, and the next Alpine layout gets the Alps and its own light back.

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
