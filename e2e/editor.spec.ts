import { expect, type Page, test } from '@playwright/test'

type Counts = { tracks: number; pieces: number; trains: number; strokes: number; switches: number }
declare global {
  interface Window {
    trestle: {
      game: {
        building: boolean
        view: string
        layout: {
          network: { tracks: unknown[]; switches: Record<string, string> }
          pieces: unknown[]
          trains: { cursor: { track: string; s: number } }[]
          strokes: unknown[]
        }
        camera: { position: { constructor: new (x: number, y: number, z: number) => unknown } }
        project(p: unknown): { x: number; y: number }
        setQuality(q: string): void
      }
      editor: { session: { busy: boolean } }
    }
  }
}

const counts = (page: Page) =>
  page.evaluate((): Counts => {
    const { network, pieces, trains, strokes } = window.trestle.game.layout
    return {
      tracks: network.tracks.length,
      pieces: pieces.length,
      trains: trains.length,
      strokes: strokes.length,
      switches: Object.keys(network.switches).length,
    }
  })
const idle = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
/** Screen position of a board point in prototype metres. */
const at = (page: Page, x: number, y: number, z: number) =>
  page.evaluate(
    ([x, y, z]) => {
      const { game } = window.trestle
      const p = game.project(new game.camera.position.constructor(x, y, z))
      return [p.x, p.y] as const
    },
    [x, y, z] as const,
  )

test.use({ viewport: { width: 960, height: 680 } })
// Each edit redraws the whole board, which takes seconds under software rendering.
test.describe.configure({ timeout: 300000 })

async function open(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto('/?test')
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 60000 })
  // Software rendering in CI draws a full-quality frame slowly. The editor does not depend on it.
  await page.evaluate(() => window.trestle.game.setQuality('economy'))
  return errors
}

test('build pauses the railway and Run returns to the moving train', async ({ page }) => {
  const errors = await open(page)
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeVisible()
  const parked = await page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)
  await page.waitForTimeout(400)
  expect(await page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)).toBe(parked)
  await page.getByRole('button', { name: 'Run trains' }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.trestle.game.view)).toBe('follow')
  expect(errors).toEqual([])
})

test('a blank board takes a one-tap circuit, scenery, a junction and undo', async ({ page }) => {
  const errors = await open(page)
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await expect(page.locator('[data-action=ed-preset-passing]')).toBeVisible()
  await page.locator('[data-action=ed-preset-passing]').click()
  await idle(page)
  expect(await counts(page)).toMatchObject({ trains: 1, switches: 2 })
  const circuit = await counts(page)

  // Branch off the far straight by dragging outward from it.
  await page.getByRole('button', { name: /^Track/ }).click()
  const [ax, ay] = await at(page, -20, 5.51, -48)
  const [bx, by] = await at(page, 30, 5.51, -95)
  await page.mouse.move(ax, ay)
  await page.mouse.down()
  await page.mouse.move(bx, by, { steps: 8 })
  await expect(page.locator('#editor-chip')).toContainText(' m')
  await page.mouse.up()
  await idle(page)
  const branched = await counts(page)
  expect(branched.tracks).toBe(circuit.tracks + 2)
  expect(branched.switches).toBe(circuit.switches + 1)

  // Place a pine inside the loop.
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-pine]').click()
  const [px, py] = await at(page, -40, 5, 0)
  await page.mouse.click(px, py)
  await idle(page)
  expect((await counts(page)).pieces).toBe(1)

  // Undo twice, then redo once, through the keyboard.
  await page.keyboard.press('ControlOrMeta+z')
  await idle(page)
  await page.keyboard.press('ControlOrMeta+z')
  await idle(page)
  expect(await counts(page)).toMatchObject({ tracks: circuit.tracks, pieces: 0 })
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await idle(page)
  expect((await counts(page)).tracks).toBe(branched.tracks)
  expect(errors).toEqual([])
})

test('the selected object is inspected, turned, copied and removed', async ({ page }) => {
  const errors = await open(page)
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-chalet]').click()
  const [x, y] = await at(page, 0, 6, 0)
  await page.mouse.click(x, y)
  await idle(page)
  await page.getByRole('button', { name: /^Select/ }).click()
  await page.mouse.click(x, y)
  await expect(page.locator('.ed-head h3')).toHaveText('Chalet')
  await page.getByRole('button', { name: 'Turn right' }).click()
  await idle(page)
  await expect(page.locator('.ed-head p')).toContainText('15°')
  await page.getByRole('button', { name: 'Duplicate' }).click()
  await idle(page)
  expect((await counts(page)).pieces).toBe(2)
  await page.getByRole('button', { name: 'Remove' }).click()
  await idle(page)
  expect((await counts(page)).pieces).toBe(1)
  await expect(page.locator('.ed-head')).toBeHidden()
  expect(errors).toEqual([])
})
