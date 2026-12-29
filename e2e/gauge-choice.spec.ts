import type { Page } from '@playwright/test'
import { expect, frames, test } from './fixture.ts'

// Choosing the gauge for a blank board. Metre comes first, and a board started without touching
// the choice is the plain metre board that Trestle has always made.

test.setTimeout(240_000)

const live = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify(window.trestle.game.layout)) as { gauge?: string })

/** The ties' width across the track, and how far anything in the rail group stands above them. */
const rails = (page: Page) =>
  page.evaluate(() => {
    type Part = {
      count: number
      isInstancedMesh?: boolean
      getMatrixAt(i: number, m: { elements: number[] }): void
      parent: { children: Part[] }
    }
    const { scene } = window.trestle.game as unknown as {
      scene: {
        getObjectByName(
          name: string,
        ): Part & { matrix: { constructor: new () => { elements: number[] } } }
      }
    }
    const ties = scene.getObjectByName('Ties')
    const m = new ties.matrix.constructor()
    ties.getMatrixAt(0, m)
    const width = Math.hypot(m.elements[8], m.elements[9], m.elements[10])
    const base = m.elements[13]
    // Masts and wires are instanced bars, so look at where every instance sits.
    let top = base
    for (const part of ties.parent.children)
      if (part.isInstancedMesh)
        for (let i = 0; i < part.count; i++) {
          part.getMatrixAt(i, m)
          top = Math.max(top, m.elements[13])
        }
    return { width, above: top - base }
  })

test('a blank board takes its gauge from the choice, and standard gauge takes track', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const group = page.getByRole('radiogroup', { name: 'Track gauge' })
  const metre = group.getByRole('radio', { name: 'Metre' })
  const standard = group.getByRole('radio', { name: 'Standard' })
  const about = page.locator('#about-blank')
  await expect(metre).toBeChecked()
  await expect(standard).not.toBeChecked()
  await expect(about).toContainText('Metre gauge: 1.000 m between the rails, with overhead wire.')

  // Arrow keys move the choice, as they do for the other radio groups.
  await metre.focus()
  await page.keyboard.press('ArrowRight')
  await expect(standard).toBeChecked()
  await expect(standard).toBeFocused()
  await expect(about).toContainText('Standard gauge: 1.435 m between the rails, no overhead wire.')
  await page.keyboard.press('ArrowLeft')
  await expect(metre).toBeChecked()
  await standard.click()
  await expect(standard).toBeChecked()
  await expect(metre).not.toBeChecked()

  await page.locator('[data-choice=blank]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.getByText('Blank standard gauge board ready for track')).toBeVisible()
  expect((await live(page)).gauge).toBe('standard')

  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Track/ }).click()
  await frames(page, 8)
  await page.mouse.move(350, 320)
  await page.mouse.down()
  await page.mouse.move(610, 320, { steps: 6 })
  await expect(page.locator('#editor-chip')).toContainText(' m')
  await page.mouse.up()
  await expect
    .poll(() => page.evaluate(() => window.trestle.game.layout.network.tracks.length))
    .toBe(1)
  // The track is laid to the standard profile: 2.59 m ties and no mast or wire above the rails.
  await expect.poll(async () => (await rails(page)).width, { timeout: 60_000 }).toBeCloseTo(2.59, 2)
  expect((await rails(page)).above).toBeLessThan(2)
  expect((await live(page)).gauge).toBe('standard')
  expect(errors).toEqual([])
})

test('the metre choice makes the same board as before, with its overhead wire', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await expect(
    page.getByRole('radiogroup', { name: 'Track gauge' }).getByRole('radio', { name: 'Metre' }),
  ).toBeChecked()
  await page.locator('[data-choice=blank]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.getByText('Blank board ready for track')).toBeVisible()
  expect((await live(page)).gauge).toBeUndefined()
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Track/ }).click()
  await frames(page, 8)
  await page.mouse.move(350, 320)
  await page.mouse.down()
  await page.mouse.move(610, 320, { steps: 6 })
  await page.mouse.up()
  await expect.poll(async () => (await rails(page)).width, { timeout: 60_000 }).toBeCloseTo(2.05, 2)
  expect((await rails(page)).above).toBeGreaterThan(4)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } })

  test('the gauge choice has 44 px targets and fits the dialog', async ({ page, errors }) => {
    await page.getByRole('button', { name: 'Layouts', exact: true }).click()
    const radios = page.getByRole('radiogroup', { name: 'Track gauge' }).getByRole('radio')
    await expect(radios).toHaveCount(2)
    for (const radio of await radios.all()) {
      const box = await radio.boundingBox()
      expect(box?.height).toBeGreaterThanOrEqual(44)
      expect(box?.width).toBeGreaterThanOrEqual(44)
    }
    const dialog = await page.locator('#modal').boundingBox()
    const group = await page.getByRole('radiogroup', { name: 'Track gauge' }).boundingBox()
    expect(group && dialog && group.x + group.width <= dialog.x + dialog.width).toBe(true)
    await radios.nth(1).tap()
    await expect(radios.nth(1)).toBeChecked()
    expect(errors).toEqual([])
  })
})

test('production offers both gauges and starts a metre board unless told otherwise', {
  tag: '@smoke',
}, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await expect(page.locator('#modal [data-choice=blank]')).toBeVisible()
  const gauges = page.getByRole('radiogroup', { name: 'Track gauge' })
  await expect(gauges.getByRole('radio')).toHaveText(['Metre', 'Standard'])
  await expect(gauges.getByRole('radio', { name: 'Metre' })).toBeChecked()
  await expect(page.locator('#about-blank')).toContainText('An empty meadow, 320 × 224 m')
  await page.locator('[data-choice=blank]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.getByText('Blank board ready for track')).toBeVisible()
  // The save sheet summary describes a plain metre board, with no gauge in it.
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=save]').click()
  await expect(page.locator('#modal .save-status')).toContainText(
    'Meadow board 320 × 224 m · no track yet',
  )
  await expect(page.locator('#modal .save-status')).not.toContainText('gauge')
  expect(errors).toEqual([])
})
