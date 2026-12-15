import type { Route } from '@playwright/test'
import { expect, test } from './fixture.ts'

// The photographs and the scenery sheet are optional pictures. Until they can paint, and if
// they never arrive, the gallery and the scenery shelf show drawings instead of empty frames.
test('route drawings and scenery marks stand in for held or missing pictures', async ({
  page,
  errors,
}) => {
  await page.setViewportSize({ width: 540, height: 960 })
  const held: Route[] = []
  await page.route(/\/routes\/lichtensee\.jpg$/, (route) => {
    held.push(route)
  })
  await page.route(/\/routes\/wintertal\.jpg$/, (route) => route.abort())
  await page.route(/\/scenery\.png$/, (route) => route.abort())

  await page.getByRole('button', { name: 'Layouts' }).click()
  const card = (id: string) => page.locator(`#modal .frame[data-id="${id}"]`)
  for (const id of ['lichtensee', 'wintertal'])
    await expect(card(id).locator('svg.plan')).toBeVisible()
  await expect(page.locator('#modal [data-choice=blank] svg.plan')).toBeVisible()
  // A failed photograph leaves its drawing; a held one replaces it once it can paint.
  await expect(card('wintertal').locator('img')).toHaveCount(0)
  await expect.poll(() => held.length).toBe(1)
  await expect(card('lichtensee').locator('svg.plan')).toBeVisible()
  await held[0].continue()
  await expect(card('lichtensee').locator('svg.plan')).toHaveCount(0)
  await expect(card('lichtensee').locator('img')).toBeVisible()
  await page.keyboard.press('Escape')

  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  const workshop = page.locator('#workshop')
  await expect(workshop).toHaveAttribute('data-plates', 'missing')
  const larch = page.getByRole('button', { name: 'Larch', exact: true })
  await expect(larch.locator('.ed-mark svg')).toBeVisible()
  await larch.focus()
  await page.keyboard.press('Enter')
  await expect(larch).toHaveAttribute('aria-pressed', 'true')

  // The sheet is tried again the next time the shelf opens, then replaces the marks.
  await page.unroute(/\/scenery\.png$/)
  await page.getByRole('button', { name: /^Track/ }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await expect(workshop).toHaveAttribute('data-plates', 'ready')
  await expect(larch.locator('.ed-mark')).toBeHidden()
  expect(errors).toEqual([])
})
