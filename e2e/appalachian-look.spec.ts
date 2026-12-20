import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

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
