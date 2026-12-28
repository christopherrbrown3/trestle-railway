import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { objects } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

type Counts = { tracks: number; pieces: number; trains: number; strokes: number; switches: number }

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

// Each edit redraws the whole board, which takes seconds under software rendering.
test.describe.configure({ timeout: 180000 })

test('build pauses the railway and Run returns to the moving train', async ({ page, errors }) => {
  const where = () => page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)
  const running = await where()
  await expect.poll(where).not.toBe(running)
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeVisible()
  const parked = await where()
  await frames(page, 6)
  expect(await where()).toBe(parked)
  await page.getByRole('button', { name: 'Run trains' }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeHidden()
  await expect.poll(() => page.evaluate(() => window.trestle.game.view)).toBe('follow')
  expect(errors).toEqual([])
})

test('a blank board takes a one-tap circuit, scenery, a junction and undo', async ({
  page,
  errors,
}) => {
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

test('the selected object is inspected, turned, copied and removed', async ({ page, errors }) => {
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

type Inside = {
  game: {
    layout: {
      land: string
      network: { tracks: { id: string; structure: string; style?: string }[] }
    }
    replace(layout: unknown): Promise<boolean>
  }
  editor: { kind: string; loaded(build: boolean): void }
}
const kind = (page: Page) => page.evaluate(() => (window.trestle as unknown as Inside).editor.kind)
const tracks = (page: Page) =>
  page.evaluate(() => (window.trestle as unknown as Inside).game.layout.network.tracks)
const notices = (page: Page) =>
  page.evaluate(() => (window as unknown as { notices: string[] }).notices.slice())
const themes = (page: Page) => page.getByRole('group', { name: 'Scenery theme' })
const styles = (page: Page) => page.getByRole('group', { name: 'Bridge style' })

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

test('both scenery trays show the matching plate for every kind', { tag: '@smoke' }, async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await expect(page.locator('#workshop')).toHaveAttribute('data-plates', 'ready')
  const seen = new Set<string>()
  for (const name of ['Alpine', 'Appalachian']) {
    const theme = themes(page).getByRole('button', { name })
    await theme.click()
    await expect(theme).toHaveAttribute('aria-pressed', 'true')
    const cells = await page.locator('.ed-palette button').evaluateAll((buttons) =>
      buttons.map((button) => {
        const plate = getComputedStyle(button, '::before')
        const mark = button.querySelector('.ed-mark')
        return {
          kind: button.getAttribute('data-action')?.slice('ed-kind-'.length),
          index: Number.parseInt(plate.getPropertyValue('--plate'), 10),
          image: plate.backgroundImage,
          display: plate.display,
          mark: mark && getComputedStyle(mark).display,
          size: plate.backgroundSize,
          position: plate.backgroundPositionX,
        }
      }),
    )
    for (const cell of cells) {
      expect(cell.image, cell.kind).toContain('/scenery.png')
      expect(cell.display, cell.kind).not.toBe('none')
      expect(cell.mark, cell.kind).toBe('none')
      expect(cell.size, cell.kind).toBe(`${100 * objects.length}% 100%`)
      expect(objects[cell.index]).toBe(cell.kind)
      expect(cell.position, cell.kind).toMatch(/%$/)
      expect(Number.parseFloat(cell.position), cell.kind).toBeCloseTo(
        (100 * cell.index) / (objects.length - 1),
      )
      seen.add(objects[cell.index])
    }
  }
  expect(seen).toEqual(new Set(objects))
  expect(errors).toEqual([])
})

test('the scenery tray switches theme without changing the chosen kind', async ({ page, errors }) => {
  // A cached 1.1.2 strip has only the first seventeen plates. Keep testing the mixed shelf.
  const short = await sharp('public/scenery.png')
    .extract({ left: 0, top: 0, width: 2720, height: 120 })
    .toBuffer()
  await page.route('**/scenery.png', (route) =>
    route.fulfill({ contentType: 'image/png', body: short }),
  )
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  // A blank board is plain land, which opens on the Alpine theme.
  await expect(themes(page).getByRole('button')).toHaveText(['Alpine', 'Appalachian'])
  await expect(themes(page).getByRole('button', { name: 'Alpine' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  const shelf = page.locator('.ed-shelf')
  await expect(shelf.locator('[data-action=ed-kind-pine]')).toBeVisible()
  await expect(shelf.locator('[data-action=ed-kind-oak]')).toHaveCount(0)
  // Shared kinds close their group: the shrub follows the boulder.
  await expect(shelf.getByRole('group', { name: 'trees' }).getByRole('button')).toHaveText([
    'Pine',
    'Larch',
    'Birch',
    'Boulder',
    'Shrub',
  ])

  await shelf.locator('[data-action=ed-kind-chalet]').click()
  await themes(page).getByRole('button', { name: 'Appalachian' }).click()
  await expect(themes(page).getByRole('button', { name: 'Appalachian' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(shelf.locator('[data-action=ed-kind-oak]')).toBeVisible()
  await expect(shelf.locator('[data-action=ed-kind-pine]')).toHaveCount(0)
  await expect(shelf.locator('[data-action=ed-kind-fence]')).toBeVisible()
  await expect(shelf.locator('[aria-pressed=true]')).toHaveCount(0)
  expect(await kind(page)).toBe('chalet')

  // Only the kinds beyond the short strip keep their marks.
  await expect(page.locator('#workshop')).toHaveAttribute('data-plates', 'ready')
  await expect(shelf.locator('[data-action=ed-kind-oak] .ed-mark')).toBeVisible()
  await expect(shelf.locator('[data-action=ed-kind-fence] .ed-mark')).toBeHidden()
  const plate = (action: string) =>
    shelf.locator(`[data-action=${action}]`).evaluate((b) => getComputedStyle(b, '::before').display)
  expect(await plate('ed-kind-fence')).not.toBe('none')
  expect(await plate('ed-kind-oak')).toBe('none')

  await shelf.locator('[data-action=ed-kind-oak]').click()
  await themes(page).getByRole('button', { name: 'Alpine' }).click()
  expect(await kind(page)).toBe('oak')
  await expect(shelf.locator('[data-action=ed-kind-chalet]')).toHaveAttribute('aria-pressed', 'false')

  // An Appalachian layout opens the tray on its own theme.
  await page.evaluate(async () => {
    const { game, editor } = window.trestle as unknown as Inside
    await game.replace({ ...structuredClone(game.layout), land: 'appalachian' })
    editor.loaded(true)
  })
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await expect(themes(page).getByRole('button', { name: 'Appalachian' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(errors).toEqual([])
})

test('the keyboard reaches the theme control, the shelf and the bridge styles in order', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  const alpine = themes(page).getByRole('button', { name: 'Alpine' })
  const appalachian = themes(page).getByRole('button', { name: 'Appalachian' })
  await alpine.focus()
  await page.keyboard.press('Tab')
  await expect(appalachian).toBeFocused()
  // The control keeps focus through the redrawn tray, and the shelf follows it.
  await page.keyboard.press('Enter')
  await expect(appalachian).toHaveAttribute('aria-pressed', 'true')
  await expect(appalachian).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-action=ed-kind-oak]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-action=ed-kind-oak]')).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('Shift+Tab')
  await expect(appalachian).toBeFocused()

  await page.getByRole('button', { name: /^Track/ }).click()
  await expect(styles(page)).toHaveCount(0)
  const bridge = page.locator('[data-action=ed-structure-bridge]')
  await bridge.focus()
  await page.keyboard.press('Enter')
  await expect(bridge).toBeFocused()
  await expect(styles(page).getByRole('button')).toHaveText(['Arch', 'Steel', 'Timber'])
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-action=ed-structure-tunnel]')).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-action=ed-style-arch]')).toBeFocused()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-action=ed-style-steel]')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('[data-action=ed-style-steel]')).toBeFocused()
  expect(errors).toEqual([])
})

test('bridge styles are chosen in Track and Select, and Select shows the bridge note', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Track/ }).click()
  await page.locator('[data-action=ed-structure-bridge]').click()
  await expect(page.locator('[data-action=ed-style-arch]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-action=ed-style-steel]').click()
  // Six metres apart must be well past the 22 px pick radius, or the second line joins the first.
  await spread(page, [0, 5, -10], [0, 5, -16], 70)
  await frames(page, 10)
  await lay(page, [-30, 5, -10], [30, 5, -10])
  expect(await tracks(page)).toMatchObject([{ structure: 'bridge', style: 'steel' }])

  // Ground track six metres away needs no note, but as a bridge it is too close to the first.
  await page.locator('[data-action=ed-structure-ground]').click()
  await expect(styles(page)).toHaveCount(0)
  await lay(page, [-30, 5, -16], [30, 5, -16])
  const laid = await tracks(page)
  expect(laid).toHaveLength(2)
  expect(laid[1]).toEqual(expect.objectContaining({ structure: 'ground' }))
  expect(laid[1].style).toBeUndefined()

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
    const ends = [tracks[1].a, tracks[1].b].map((id) => nodes.find((n) => n.id === id))
    const [a, b] = ends as { x: number; y: number; z: number }[]
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2] as const
  })
  const [sx, sy] = await at(page, ...mid)
  await page.mouse.click(sx, sy)
  await expect(page.locator('.ed-head h3')).toHaveText('Straight track')
  await expect(styles(page)).toHaveCount(0)
  const before = (await notices(page)).length
  await page.locator('[data-action=ed-set-bridge]').click()
  await idle(page)
  // The note is soft: the bridge is built, and Select says why it may clash, as Track does.
  await expect
    .poll(async () => (await notices(page)).slice(before).join('\n'))
    .toContain('Bridge tracks are less than 8 m apart')
  expect((await tracks(page))[1]).toEqual(expect.objectContaining({ structure: 'bridge' }))
  await expect(page.locator('.ed-head p')).toContainText('arch bridge')
  await expect(page.locator('[data-action=ed-restyle-arch]')).toHaveAttribute('aria-pressed', 'true')
  await page.locator('[data-action=ed-restyle-timber]').click()
  await idle(page)
  expect((await tracks(page))[1]).toMatchObject({ structure: 'bridge', style: 'timber' })
  await expect(page.locator('.ed-head p')).toContainText('timber bridge')

  // Arch is the absent style, and leaving the bridge drops the style with it.
  await page.locator('[data-action=ed-restyle-arch]').click()
  await idle(page)
  expect((await tracks(page))[1].style).toBeUndefined()
  await page.locator('[data-action=ed-restyle-steel]').click()
  await idle(page)
  await page.locator('[data-action=ed-set-tunnel]').click()
  await idle(page)
  expect((await tracks(page))[1]).toMatchObject({ structure: 'tunnel' })
  expect((await tracks(page))[1].style).toBeUndefined()
  await expect(styles(page)).toHaveCount(0)
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true })

  test('every tray control is at least 44 px on a coarse pointer', async ({ page, errors }) => {
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
    const small = () =>
      page.locator('.ed-tray button').evaluateAll((buttons) =>
        buttons
          .filter((b) => b.getClientRects().length)
          .map((b) => {
            const r = b.getBoundingClientRect()
            return { action: (b as HTMLElement).dataset.action, w: r.width, h: r.height }
          })
          .filter((r) => r.w < 44 - 0.01 || r.h < 44 - 0.01),
      )
    await page.getByRole('button', { name: 'Build', exact: true }).click()
    await page.getByRole('button', { name: /^Scenery/ }).click()
    await expect(themes(page)).toBeVisible()
    expect(await small()).toEqual([])
    await themes(page).getByRole('button', { name: 'Appalachian' }).click()
    await expect(page.locator('[data-action=ed-kind-oak]')).toBeVisible()
    expect(await small()).toEqual([])

    await page.getByRole('button', { name: /^Track/ }).click()
    await page.locator('[data-action=ed-structure-bridge]').click()
    await expect(styles(page)).toBeVisible()
    expect(await small()).toEqual([])

    // The selected-track detail, with its style picker.
    const id = await page.evaluate(
      () => (window.trestle as unknown as Inside).game.layout.network.tracks[0].id,
    )
    await page.evaluate((id) => {
      const editor = window.trestle.editor as unknown as {
        select(target: { kind: 'track'; id: string }): void
      }
      editor.select({ kind: 'track', id })
    }, id)
    await page.locator('[data-action=ed-set-bridge]').click()
    await idle(page)
    await expect(styles(page)).toBeVisible()
    expect(await small()).toEqual([])
    expect(errors).toEqual([])
  })
})
