import type { Page } from '@playwright/test'
import { expect, test } from './fixture.ts'

// Software graphics can need minutes of wall clock for several rebuilds of the scene.
test.setTimeout(240_000)

const pieces = (page: Page) => page.evaluate(() => window.trestle.game.layout.pieces.length)
const idle = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
const guard = (page: Page) => page.locator('[data-collection=guard]')
const gallery = (page: Page) => page.locator('[data-collection=browse]')

/** Open the gallery and ask for a blank board, which asks first when there is unsaved work. */
async function blank(page: Page) {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await gallery(page).locator('[data-choice=blank]').click()
}

/** Put one pine near the middle of the board. */
async function pine(page: Page) {
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-pine]').click()
  const [x, y] = await page.evaluate(() => {
    const { game } = window.trestle
    const p = game.project(new game.camera.position.constructor(0, 5.5, 0))
    return [p.x, p.y] as const
  })
  await page.mouse.click(x, y)
  await expect.poll(() => pieces(page)).toBe(1)
  await idle(page)
}

async function step(page: Page, way: 'Undo' | 'Redo', count: number) {
  await page.getByRole('button', { name: way, exact: true }).click()
  await expect.poll(() => pieces(page)).toBe(count)
  await idle(page)
}

test('undoing every edit leaves nothing to save, and redoing it does', async ({ page, errors }) => {
  await blank(page)
  await expect(page.locator('#modal')).toBeHidden()
  await pine(page)
  await step(page, 'Undo', 0)
  await blank(page)
  await expect(guard(page)).toHaveCount(0)
  await expect(page.locator('#modal')).toBeHidden()

  await pine(page)
  await step(page, 'Undo', 0)
  await step(page, 'Redo', 1)
  await blank(page)
  await expect(guard(page)).toBeVisible()
  await expect(guard(page)).toContainText('not saved')
  expect(errors).toEqual([])
})

test('after a save, only a board that differs from what was saved asks first', async ({
  page,
  errors,
}) => {
  await blank(page)
  await pine(page)
  await page.getByRole('button', { name: 'Layouts' }).click()
  await gallery(page).locator('[data-choice=save]').click()
  await page.locator('[data-collection=save] button[type=submit]').click()
  await expect(page.locator('#modal')).toBeHidden()

  // Undo steps back past the save, so the saved copy and the table now differ.
  await step(page, 'Undo', 0)
  await blank(page)
  await expect(guard(page)).toBeVisible()
  await guard(page).locator('[data-choice=back]').click()
  await page.keyboard.press('Escape')
  await expect(page.locator('#modal')).toBeHidden()

  await step(page, 'Redo', 1)
  await blank(page)
  await expect(guard(page)).toHaveCount(0)
  await expect.poll(() => pieces(page)).toBe(0)
  expect(errors).toEqual([])
})
