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

// Playtests have reported black cards on a narrow screen. The pictures must reach the screen,
// and the title's shade must leave them in view even where a renderer draws it solid.
test.describe('layout card pictures', () => {
  test.use({ deviceScaleFactor: 1 })

  for (const width of [390, 540, 1920]) {
    test(`stay in view at ${width}px`, async ({ page, errors }) => {
      await page.setViewportSize({ width, height: 960 })
      await page.getByRole('button', { name: 'Layouts' }).click()
      const cards = page.locator('#modal .frame')
      await expect(page.locator('#modal .frame img[data-photo]')).toHaveCount(3)
      await expect(page.locator('#modal .frame svg.plan:not(.blank)')).toHaveCount(0)

      /** The share of the top third of each card that is not near-black. */
      const lit = async () => {
        const shares: number[] = []
        for (const card of await cards.all()) {
          const png = (await card.screenshot({ animations: 'disabled' })).toString('base64')
          shares.push(
            await page.evaluate(async (data) => {
              const img = new Image()
              img.src = `data:image/png;base64,${data}`
              await img.decode()
              const canvas = document.createElement('canvas')
              canvas.width = img.width
              canvas.height = Math.floor(img.height / 3)
              const ctx = canvas.getContext('2d') as CanvasRenderingContext2D
              ctx.drawImage(img, 0, 0)
              const { data: px } = ctx.getImageData(0, 0, canvas.width, canvas.height)
              let bright = 0
              for (let i = 0; i < px.length; i += 4)
                if (Math.max(px[i], px[i + 1], px[i + 2]) > 45) bright++
              return bright / (px.length / 4)
            }, png),
          )
        }
        return shares
      }

      for (const share of await lit()) expect(share).toBeGreaterThan(0.75)
      // Stand in for a renderer that ignores the gradient's transparency.
      await page.addStyleTag({ content: '#modal .frame::after { background: #060f0c !important }' })
      for (const share of await lit()) expect(share).toBeGreaterThan(0.75)
      expect(errors).toEqual([])
    })
  }
})

// The browser-test build's three pictures are checked above; this opens the production build.
test('the production build offers all three layouts, each with its picture', async ({ page }) => {
  // The production build does not pace its drawing, so software graphics need longer.
  test.setTimeout(180_000)
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/')
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
  await page.getByRole('button', { name: 'Layouts' }).click()
  const cards = page.locator('#modal [data-choice=builtin]')
  await expect(cards).toHaveCount(3)
  expect(
    await cards.evaluateAll((all) => all.map((card) => (card as HTMLElement).dataset.id)),
  ).toEqual(['lichtensee', 'wintertal', 'laurelgap'])
  await expect(page.locator('#modal .frame img[data-photo]')).toHaveCount(3)
  await expect(page.locator('#modal .frame svg.plan:not(.blank)')).toHaveCount(0)
  expect(errors).toEqual([])
})
