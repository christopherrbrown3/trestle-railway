import type { Page } from '@playwright/test'
import sharp from 'sharp'
import { type Kind, objects } from '../src/world/types.ts'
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

/** The kinds with a second, green plate, in the order of public/scenery-summer.png. */
const SUMMER: Kind[] = ['oak', 'maple', 'poplar']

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
      expect(cell.display, cell.kind).not.toBe('none')
      expect(cell.mark, cell.kind).toBe('none')
      // A blank board is plain land, where the oak, maple and poplar stand in green leaf.
      const green = SUMMER.indexOf(cell.kind as Kind)
      if (green >= 0) {
        expect(cell.image, cell.kind).toContain('/scenery-summer.png')
        expect(cell.size, cell.kind).toBe(`${100 * SUMMER.length}% 100%`)
        expect(Number.parseFloat(cell.position), cell.kind).toBeCloseTo(50 * green)
        seen.add(objects[cell.index])
        continue
      }
      expect(cell.image, cell.kind).toContain('/scenery.png')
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

test('opening Laurel Gap under an open tray brings back the autumn plates', async ({
  page,
  errors,
}) => {
  test.setTimeout(300_000)
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await themes(page).getByRole('button', { name: 'Appalachian' }).click()
  const oak = page.locator('.ed-shelf [data-action=ed-kind-oak]')
  const plate = () => oak.evaluate((b) => getComputedStyle(b, '::before').backgroundImage)
  await expect.poll(plate).toContain('/scenery-summer.png')

  // Laurel Gap opens on the same theme, so only the land tells the shelf to change.
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=builtin][data-id="laurelgap"]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 240_000 })
  await expect(page.locator('#world')).toHaveText('Laurel Gap')
  // A layout opens in Operate. The tray it left behind is drawn again on the way back to Build.
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(oak).toBeVisible()
  await expect.poll(plate).toContain('/scenery.png')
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
  // The shelf's groups come next, then the plates. The arrows over its ends are for the hand.
  for (const group of ['trees', 'buildings', 'details']) {
    await page.keyboard.press('Tab')
    await expect(page.locator(`[data-action=ed-group-${group}]`)).toBeFocused()
  }
  await page.keyboard.press('Tab')
  await expect(page.locator('[data-action=ed-kind-oak]')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-action=ed-kind-oak]')).toHaveAttribute('aria-pressed', 'true')
  for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+Tab')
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

type Piece = { id: string; kind: string; x: number; z: number }
const pieces = (page: Page) =>
  page.evaluate(() => window.trestle.game.layout.pieces as unknown as Piece[])
const eye = (page: Page) =>
  page.evaluate(() => {
    const { x, y, z } = window.trestle.game.camera.position as unknown as Record<string, number>
    return [x, y, z].map((n) => Math.round(n * 10) / 10)
  })
/** The outline drawn round the selection, in CSS pixels. */
const outline = (page: Page) =>
  page.locator('#editor-overlay').evaluate((overlay) => {
    const all = [...overlay.querySelectorAll('.select')].map((e) => e.getBoundingClientRect())
    const left = Math.min(...all.map((r) => r.left)),
      right = Math.max(...all.map((r) => r.right)),
      top = Math.min(...all.map((r) => r.top)),
      bottom = Math.max(...all.map((r) => r.bottom))
    return { left, right, top, bottom }
  })
/**
 * Press, slide and lift one finger. Playwright has taps but no touch drag that works in WebKit, so
 * this sends the pointer events a finger makes. Capture needs a live pointer, so it is left out.
 */
const finger = (page: Page, from: readonly [number, number], by: readonly [number, number]) =>
  page.locator('canvas#railway').evaluate(
    (canvas, [[x, y], [dx, dy]]) => {
      const capture = canvas.setPointerCapture
      canvas.setPointerCapture = () => {}
      const send = (type: string, k: number) =>
        canvas.dispatchEvent(
          new PointerEvent(type, {
            pointerId: 77,
            pointerType: 'touch',
            isPrimary: true,
            bubbles: true,
            button: type === 'pointermove' ? -1 : 0,
            buttons: type === 'pointerup' ? 0 : 1,
            clientX: x + dx * k,
            clientY: y + dy * k,
          }),
        )
      send('pointerdown', 0)
      for (let i = 1; i <= 8; i++) send('pointermove', i / 8)
      send('pointerup', 1)
      canvas.setPointerCapture = capture
    },
    [from, by] as const,
  )
/** A blank board seen close, with a pine in the middle of the view, chosen with Select. */
async function pine(page: Page) {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-pine]').click()
  await spread(page, [0, 0, 0], [0, 0, 6], 40)
  await frames(page, 12)
  const spot = await at(page, 0, 0, 0)
  await page.touchscreen.tap(...spot)
  await idle(page)
  await expect.poll(async () => (await pieces(page)).length).toBe(1)
  await page.getByRole('button', { name: /^Select/ }).click()
  await page.touchscreen.tap(...spot)
  await expect(page.locator('.ed-head h3')).toHaveText('Pine')
  await frames(page, 4)
}

for (const width of [390, 540])
  test.describe(`by touch at ${width} px`, () => {
    test.use({ viewport: { width, height: 844 }, hasTouch: true })

    // WebKit in CI draws in software and has minutes to spare for one of these, not for all.
    const tag = width === 540 ? '@smoke' : []
    test('a finger drags the selected tree by its crown', { tag }, async ({ page, errors }) => {
      await pine(page)
      const box = await outline(page)
      const crown = [(box.left + box.right) / 2, box.top + (box.bottom - box.top) * 0.12] as const
      const [before] = await pieces(page)
      const view = await eye(page)
      await finger(page, crown, [-60, 45])
      await idle(page)
      const moved = async () => {
        const [{ x, z }] = await pieces(page)
        return Math.hypot(x - before.x, z - before.z)
      }
      await expect.poll(moved).toBeGreaterThan(3)
      expect(await eye(page)).toEqual(view)
      // The foot of the tree went where the finger did. A portrait view turns the board, so this
      // is measured on the screen.
      const foot = async ({ x, z }: Piece) => at(page, x, 0, z)
      const [fx, fy] = await foot(before)
      const [tx, ty] = await foot((await pieces(page))[0])
      expect(Math.abs(tx - fx + 60)).toBeLessThan(3)
      expect(Math.abs(ty - fy - 45)).toBeLessThan(3)
      await page.getByRole('button', { name: 'Undo' }).click()
      await idle(page)
      await expect.poll(moved).toBeLessThan(0.01)

      // Open ground still moves the view, and leaves the tree alone.
      await finger(page, [40, 330], [50, 40])
      await expect.poll(() => eye(page)).not.toEqual(view)
      expect(await moved()).toBeLessThan(0.01)
      expect(errors).toEqual([])
    })

    test('the scenery groups are in plain sight and one tap away', async ({ page, errors }) => {
      await page.getByRole('button', { name: 'Layouts' }).click()
      await page.locator('[data-choice=blank]').click()
      await page.getByRole('button', { name: /^Scenery/ }).click()
      const tabs = page.getByRole('group', { name: 'Scenery groups' }).getByRole('button')
      const lit = page.locator('.ed-groups [aria-current=true]')
      const shelf = page.locator('.ed-shelf')
      await expect(tabs).toHaveText(['Trees', 'Buildings', 'Details'])
      await expect(lit).toHaveText('Trees')
      const inside = await page.locator('.ed-tray').evaluate((tray) => {
        const frame = tray.getBoundingClientRect()
        const all = [...tray.querySelectorAll('.ed-shelf-head button')]
        const boxes = all.map((b) => b.getBoundingClientRect())
        return {
          contained: boxes.every((r) => r.left >= frame.left && r.right <= frame.right),
          rows: new Set(boxes.map((r) => Math.round(r.top + r.height / 2))).size,
        }
      })
      expect(inside).toEqual({ contained: true, rows: 1 })

      /** The plate is on the shelf, clear of the arrow at either end. */
      const clear = (kind: string) =>
        expect
          .poll(() =>
            shelf.evaluate((s, kind) => {
              const view = s.getBoundingClientRect()
              const plate = s.querySelector(`[data-action=ed-kind-${kind}]`)
              const r = plate?.getBoundingClientRect()
              return !!r && r.left >= view.left + 43 && r.right <= view.right - 43
            }, kind),
          )
          .toBe(true)
      await tabs.nth(1).tap()
      await expect(lit).toHaveText('Buildings')
      await clear('station')
      // The rule before the group parks under the arrow, so it is not drawn there.
      await expect
        .poll(() =>
          shelf.evaluate((s) => {
            const view = s.getBoundingClientRect()
            return [...s.querySelectorAll('.rule')].filter((rule) => {
              const r = rule.getBoundingClientRect()
              const near = r.left - view.left
              return getComputedStyle(rule).visibility === 'visible' && near > 0 && near < 60
            }).length
          }),
        )
        .toBe(0)
      await tabs.nth(2).tap()
      await expect(lit).toHaveText('Details')
      // Another theme opens on the same group.
      await themes(page).getByRole('button', { name: 'Appalachian' }).tap()
      await expect(lit).toHaveText('Details')
      await clear('coalpile')

      // An arrow moves the shelf along, and leaves when there is no more that way. Without the
      // slide each step lands at once, however slowly the page is drawn.
      await page.emulateMedia({ reducedMotion: 'reduce' })
      const left = page.locator('.ed-more-left')
      const right = page.locator('.ed-more-right')
      const offset = () => shelf.evaluate((s) => s.scrollLeft)
      await tabs.nth(0).tap()
      await expect(lit).toHaveText('Trees')
      await expect(left).toBeHidden()
      expect(await offset()).toBe(0)
      await right.tap()
      await expect.poll(offset).toBeGreaterThan(100)
      await expect(left).toBeVisible()
      await left.tap()
      await expect.poll(offset).toBe(0)
      await expect(left).toBeHidden()
      // Moved by hand, the shelf lights the tab of what it shows.
      await right.tap()
      await shelf.evaluate((s) => s.scrollTo(s.scrollWidth, 0))
      await expect(lit).toHaveText('Details')
      await expect(right).toBeHidden()
      expect(errors).toEqual([])
    })
  })

test('a mouse drags the selected tree by its crown and still grabs another at once', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-pine]').click()
  await spread(page, [0, 0, 0], [0, 0, 6], 40)
  await frames(page, 12)
  const spots = [await at(page, 0, 0, 0), await at(page, 22, 0, 0)]
  for (const spot of spots) {
    await page.mouse.click(...spot)
    await idle(page)
  }
  await expect.poll(async () => (await pieces(page)).length).toBe(2)
  await page.getByRole('button', { name: /^Select/ }).click()
  await page.mouse.click(...spots[0])
  await expect(page.locator('.ed-head h3')).toHaveText('Pine')
  await frames(page, 4)
  const [first, second] = await pieces(page)
  const drag = async (x: number, y: number) => {
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 50, y + 40, { steps: 6 })
    await page.mouse.up()
    await idle(page)
  }
  const box = await outline(page)
  await drag((box.left + box.right) / 2, box.top + (box.bottom - box.top) * 0.12)
  await expect.poll(async () => (await pieces(page))[0].x).toBeLessThan(first.x - 1)
  expect((await pieces(page))[1]).toMatchObject({ x: second.x, z: second.z })
  await drag(...spots[1])
  await expect.poll(async () => (await pieces(page))[1].x).toBeLessThan(second.x - 1)
  expect(errors).toEqual([])
})

test('the piece the Scenery tray is showing drags instead of dropping another', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=blank]').click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await page.locator('[data-action=ed-kind-pine]').click()
  await spread(page, [0, 0, 0], [0, 0, 6], 40)
  await frames(page, 12)
  const [x, y] = await at(page, 0, 0, 0)
  await page.mouse.click(x, y)
  await idle(page)
  await expect.poll(async () => (await pieces(page)).length).toBe(1)
  // Shift + click selects without leaving the Scenery tool.
  await page.keyboard.down('Shift')
  await page.mouse.click(x, y)
  await page.keyboard.up('Shift')
  await expect(page.locator('.ed-head h3')).toHaveText('Pine')
  await expect(page.locator('.ed-tray .ed-hint')).toHaveText('Drag it to move it.')
  await frames(page, 4)
  const [before] = await pieces(page)
  await page.mouse.move(x, y)
  await page.mouse.down()
  await page.mouse.move(x - 60, y + 45, { steps: 6 })
  await page.mouse.up()
  await idle(page)
  await expect.poll(async () => (await pieces(page))[0].x).not.toBe(before.x)
  expect(await pieces(page)).toHaveLength(1)
  expect(errors).toEqual([])
})
