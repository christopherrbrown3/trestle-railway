import type { Page } from '@playwright/test'
import { expect, frames, test } from './fixture.ts'

// The bridge styles end to end: Track lays a steel bridge and then a timber one, each drawing
// its own structure, and undo and redo carry the style back through both the Track tray and the
// Select detail. CI runs this file on Chromium; the WebKit job carries only the @smoke tests.

const tracks = (page: Page) =>
  page.evaluate(() => {
    const { network } = (
      window.trestle as unknown as {
        game: { layout: { network: { tracks: { id: string; structure: string; style?: string }[] } } }
      }
    ).game.layout
    return network.tracks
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

/** How many live meshes with this name the scene holds. */
const named = (page: Page, name: string) =>
  page.evaluate((n) => {
    let found = 0
    ;(
      window.trestle as unknown as {
        game: { scene: { traverse(visit: (o: { name?: string }) => void): void } }
      }
    ).game.scene.traverse((o) => {
      if (o.name === n) found++
    })
    return found
  }, name)

/** Zoom in until two board points are at least this many pixels apart, beyond the pick radius. */
async function spread(
  page: Page,
  a: [number, number, number],
  b: [number, number, number],
  px: number,
) {
  for (let i = 0; i < 16; i++) {
    const [ax, ay] = await at(page, ...a)
    const [bx, by] = await at(page, ...b)
    if (Math.hypot(ax - bx, ay - by) >= px) return
    await page.keyboard.press('=')
    await frames(page, 4)
  }
  throw new Error('The view did not zoom in far enough.')
}

/** Drag a straight from one board point to another with the Track tool. */
async function lay(page: Page, from: [number, number, number], to: [number, number, number]) {
  const [ax, ay] = await at(page, ...from)
  const [bx, by] = await at(page, ...to)
  await page.mouse.move(ax, ay)
  await page.mouse.down()
  await page.mouse.move(bx, by, { steps: 8 })
  await page.mouse.up()
  await idle(page)
}

// Each edit redraws the whole board, which takes seconds under software rendering.
test.describe.configure({ timeout: 180000 })

test('Track lays each bridge style, and undo and redo restore it in both pickers', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Track/ }).click()
  await page.locator('[data-action=ed-structure-bridge]').click()
  await page.locator('[data-action=ed-style-steel]').click()
  // Six metres apart must be well past the 22 px pick radius, or the second line joins the first.
  await spread(page, [0, 5, -10], [0, 5, -16], 70)
  await frames(page, 10)
  await lay(page, [-30, 5, -10], [30, 5, -10])
  expect(await tracks(page)).toMatchObject([{ structure: 'bridge', style: 'steel' }])
  await frames(page, 4)
  // The steel deck is on the table and draws its own trestles.
  expect(await named(page, 'Steel trestles')).toBe(1)

  // The Track picker's next choice is what the next bridge gets.
  await page.locator('[data-action=ed-style-timber]').click()
  await lay(page, [-30, 5, -16], [30, 5, -16])
  expect(await tracks(page)).toMatchObject([
    { structure: 'bridge', style: 'steel' },
    { structure: 'bridge', style: 'timber' },
  ])
  await frames(page, 4)
  expect(await named(page, 'Timber trestles')).toBe(1)

  // Undo takes the timber bridge away and redo brings it back with its style.
  await page.keyboard.press('ControlOrMeta+z')
  await idle(page)
  expect(await tracks(page)).toMatchObject([{ structure: 'bridge', style: 'steel' }])
  expect(await named(page, 'Timber trestles')).toBe(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await idle(page)
  expect(await tracks(page)).toMatchObject([
    { structure: 'bridge', style: 'steel' },
    { structure: 'bridge', style: 'timber' },
  ])
  expect(await named(page, 'Timber trestles')).toBe(1)

  // Select shows the steel bridge's own style, and a restyle survives undo and redo.
  await page.getByRole('button', { name: /^Select/ }).click()
  const mid = await page.evaluate(() => {
    const { nodes, tracks } = (
      window.trestle.game.layout as unknown as {
        network: {
          nodes: { id: string; x: number; y: number; z: number }[]
          tracks: { a: string; b: string }[]
        }
      }
    ).network
    const ends = [tracks[0].a, tracks[0].b].map((id) => nodes.find((n) => n.id === id))
    const [a, b] = ends as { x: number; y: number; z: number }[]
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2] as const
  })
  const [sx, sy] = await at(page, ...mid)
  await page.mouse.click(sx, sy)
  await expect(page.locator('.ed-head h3')).toHaveText('Straight track')
  await expect(page.locator('[data-action=ed-restyle-steel]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-action=ed-restyle-timber]').click()
  await idle(page)
  expect((await tracks(page))[0]).toMatchObject({ structure: 'bridge', style: 'timber' })
  await page.keyboard.press('ControlOrMeta+z')
  await idle(page)
  expect((await tracks(page))[0]).toMatchObject({ structure: 'bridge', style: 'steel' })
  await expect(page.locator('[data-action=ed-restyle-steel]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await idle(page)
  expect((await tracks(page))[0]).toMatchObject({ structure: 'bridge', style: 'timber' })
  await expect(page.locator('[data-action=ed-restyle-timber]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(errors).toEqual([])
})
