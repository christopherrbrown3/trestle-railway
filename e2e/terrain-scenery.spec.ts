import type { Page } from '@playwright/test'
import sharp from 'sharp'
import type { Vector3 } from 'three'
import { expect, frames, test } from './fixture.ts'

/** What these tests read of the running app beyond the shared fixture. */
type Inside = {
  game: {
    ground(x: number, y: number): { x: number; z: number } | undefined
    camera: { position: Vector3 }
    field: { at(x: number, z: number): number; stride: number; heights: Float32Array }
    layout: {
      width: number
      depth: number
      strokes: { x: number; z: number; delta: number }[]
      pieces: { id: string; kind: string; x: number; z: number }[]
    }
    table: {
      earth: { surface: { geometry: { attributes: { position: { array: Float32Array } } } } }
    }
  }
}
const idle = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
const pieces = (page: Page) =>
  page.evaluate(() => (window.trestle as unknown as Inside).game.layout.pieces.length)
const strokes = (page: Page) =>
  page.evaluate(() => (window.trestle as unknown as Inside).game.layout.strokes)
const eye = (page: Page) =>
  page.evaluate(() => {
    const { x, z } = window.trestle.game.camera.position as unknown as Record<string, number>
    return [Math.round(x), Math.round(z)]
  })
/** The height of the drawn ground at a grid point, and the height the board says it has. */
const heights = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([x, z]) => {
      const { game } = window.trestle as unknown as Inside
      const { width, depth } = game.layout
      const i = (z + depth / 2) * game.field.stride + x + width / 2
      const { array } = game.table.earth.surface.geometry.attributes.position
      return { drawn: array[i * 3 + 1], held: game.field.heights[i] }
    },
    [x, z],
  )
async function blank(page: Page, tool: RegExp) {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: tool }).click()
  await idle(page)
}
async function closer(page: Page, presses: number) {
  for (let i = 0; i < presses; i++) await page.keyboard.press('=')
  // The view glides in. A tap aimed before it stops lands beside what it was meant for.
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        const { position } = (window.trestle as unknown as Inside).game.camera
        let last = position.clone()
        let calm = 0
        const look = () => {
          calm = last.distanceTo(position) < 0.01 ? calm + 1 : 0
          last = position.clone()
          if (calm < 10) requestAnimationFrame(look)
          else done()
        }
        requestAnimationFrame(look)
      }),
  )
}

test.describe.configure({ timeout: 180000 })

test.describe('the ground under a brush', () => {
  // Contours are a pixel or two wide, so this is drawn at full density in a small window.
  test.use({ deviceScaleFactor: 1, viewport: { width: 640, height: 480 } })

  test('rises while the brush is held, and one tap shows', { tag: '@smoke' }, async ({
    page,
    errors,
  }) => {
    await blank(page, /^Terrain/)
    await closer(page, 6)
    const spot = [320, 200] as const
    const picture = async () => {
      await page.mouse.move(40, 200)
      await frames(page, 4)
      const clip = { x: spot[0] - 60, y: spot[1] - 60, width: 120, height: 120 }
      return sharp(await page.screenshot({ clip }))
        .greyscale()
        .raw()
        .toBuffer()
    }
    const before = await picture()
    await page.mouse.click(...spot)
    await idle(page)
    expect(await strokes(page)).toHaveLength(1)
    const after = await picture()
    // On 2.0.0 one tap changed an eighth of the pixels here, by so little that nobody saw it.
    const changed = after.filter((v, i) => Math.abs(v - before[i]) > 8).length / after.length
    expect(changed).toBeGreaterThan(0.25)

    // Hold: the drawn ground goes up before anything is committed, and stays where it was let go.
    const at = await page.evaluate(([x, y]) => {
      const p = (window.trestle as unknown as Inside).game.ground(x, y)
      return p && ([Math.round(p.x), Math.round(p.z)] as const)
    }, spot)
    if (!at) throw new Error('The brush is off the board.')
    const start = await heights(page, ...at)
    expect(start.drawn).toBeCloseTo(start.held, 3)
    await page.mouse.move(...spot)
    await page.mouse.down()
    await expect.poll(async () => (await heights(page, ...at)).drawn).toBeGreaterThan(start.held + 2)
    expect((await heights(page, ...at)).held).toBeCloseTo(start.held, 3)
    await expect(page.locator('#editor-chip')).toContainText('(+')
    await page.mouse.up()
    await idle(page)
    let end = await heights(page, ...at)
    expect(end.held).toBeGreaterThan(start.held + 2)
    expect(end.drawn).toBeCloseTo(end.held, 3)

    // A finger at rest trembles by a pixel or so. That is still holding, and costs no search for
    // the ground, which takes 50 ms on the largest board.
    await page.evaluate(() => {
      const { game } = window.trestle as unknown as Inside
      const ground = game.ground.bind(game)
      Object.assign(window, { looked: 0 })
      game.ground = (x, y) => {
        ;(window as unknown as { looked: number }).looked++
        return ground(x, y)
      }
    })
    const looked = () => page.evaluate(() => (window as unknown as { looked: number }).looked)
    await page.mouse.move(...spot)
    await page.mouse.down()
    const first = await looked()
    let built = 0
    for (let i = 0; i < 150 && built < 2; i++) {
      await page.mouse.move(spot[0] + (i % 2), spot[1] + ((i >> 1) % 2))
      await page.waitForTimeout(40)
      built = (await heights(page, ...at)).drawn - end.held
    }
    expect(built).toBeGreaterThanOrEqual(2)
    expect(await looked()).toBe(first)
    await page.mouse.up()
    await idle(page)
    end = await heights(page, ...at)

    // Esc drops a stroke in hand and the ground settles back.
    await page.mouse.move(...spot)
    await page.mouse.down()
    await expect.poll(async () => (await heights(page, ...at)).drawn).toBeGreaterThan(end.held + 0.5)
    await page.keyboard.press('Escape')
    await expect.poll(async () => (await heights(page, ...at)).drawn).toBeCloseTo(end.held, 3)
    await page.mouse.up()
    await idle(page)
    expect((await heights(page, ...at)).held).toBeCloseTo(end.held, 3)
    expect(errors).toEqual([])
  })
})

test('placing repeats by tap alone, and says how to stop', async ({ page, errors }) => {
  await blank(page, /^Scenery/)
  await page.locator('[data-action=ed-kind-chalet]').click()
  const status = page.locator('.ed-placing')
  await expect(status).toContainText('Placing Chalet')
  await closer(page, 4)
  await page.mouse.click(400, 250)
  await idle(page)
  await expect.poll(() => pieces(page)).toBe(1)

  // A drag from open ground moves the view and sets nothing down.
  const seen = await eye(page)
  await page.mouse.move(640, 300)
  await page.mouse.down()
  await page.mouse.move(560, 260, { steps: 6 })
  await page.mouse.up()
  await idle(page)
  await expect.poll(() => eye(page)).not.toEqual(seen)
  expect(await pieces(page)).toBe(1)
  await page.mouse.move(560, 300)
  await page.mouse.down()
  await page.mouse.move(640, 340, { steps: 6 })
  await page.mouse.up()
  await frames(page, 12)

  // The next tap still places, and a tap on what stands there selects it.
  await page.mouse.click(640, 250)
  await idle(page)
  await expect.poll(() => pieces(page)).toBe(2)
  await page.mouse.move(641, 250)
  await expect(page.locator('#editor-chip')).toHaveText('Select Chalet')
  await page.mouse.click(641, 250)
  await expect(page.locator('.ed-head h3')).toHaveText('Chalet')
  expect(await pieces(page)).toBe(2)
  // Beside it, a tap only lets it go.
  await page.mouse.click(520, 400)
  await expect(page.locator('.ed-head')).toBeHidden()
  expect(await pieces(page)).toBe(2)

  await page.getByRole('button', { name: 'Stop placing' }).click()
  await expect(status).not.toContainText('Placing')
  await expect(page.locator('.ed-palette [aria-pressed=true]')).toHaveCount(0)
  await page.mouse.click(520, 400)
  await idle(page)
  expect(await pieces(page)).toBe(2)
  // Choosing a piece starts again, and Esc stops.
  await page.locator('[data-action=ed-kind-inn]').click()
  await expect(status).toContainText('Placing Inn')
  await page.keyboard.press('Escape')
  await expect(status).not.toContainText('Placing')
  expect(errors).toEqual([])
})

test.describe('by touch', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })
  test('a second tap on a piece selects it', { tag: '@smoke' }, async ({ page, errors }) => {
    await blank(page, /^Scenery/)
    await page.locator('[data-action=ed-kind-pine]').tap()
    await expect(page.getByRole('button', { name: 'Stop placing' })).toBeInViewport()
    await closer(page, 6)
    await page.touchscreen.tap(195, 330)
    await idle(page)
    await expect.poll(() => pieces(page)).toBe(1)
    await page.touchscreen.tap(197, 327)
    await expect(page.locator('.ed-head h3')).toHaveText('Pine')
    expect(await pieces(page)).toBe(1)
    await page.touchscreen.tap(80, 420)
    await expect(page.locator('.ed-placing')).toContainText('Placing Pine')
    expect(await pieces(page)).toBe(1)
    await page.touchscreen.tap(80, 420)
    await idle(page)
    await expect.poll(() => pieces(page)).toBe(2)
    expect(errors).toEqual([])
  })
})
