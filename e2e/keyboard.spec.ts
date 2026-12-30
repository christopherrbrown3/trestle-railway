import type { Page } from '@playwright/test'
import { expect, noticed, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; keep the budget scoped to this file.
// Each test loads the railway once, since a load costs most of a CI minute.
test.setTimeout(180_000)

type Editing = { keyboard: boolean; selection?: unknown; session: { busy: boolean } }
const editor = (page: Page) =>
  page.evaluate(() => {
    const { keyboard, selection } = window.trestle.editor as unknown as Editing
    return { keyboard, selected: selection !== undefined }
  })
const pieces = (page: Page) => page.evaluate(() => window.trestle.game.layout.pieces.length)
const idle = (page: Page) =>
  expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
const inDialog = (page: Page) =>
  page.evaluate(() => document.querySelector('#modal')?.contains(document.activeElement) ?? false)
/** Layouts saved in this browser, counted from the shelf's own keys. */
const saved = (page: Page) =>
  page.evaluate(
    () => Object.keys(localStorage).filter((key) => key.startsWith('trestle.layout.')).length,
  )

test('dialogs keep focus (#69), Enter stays on its control (#72) and WASD drives (#44, #58)', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  await expect(page.locator('#loading')).toBeHidden()
  const dialog = page.locator('#modal[open]')

  // #69 Tab stays in the Layouts dialog in both directions, wraps past Save current, and Esc
  // returns focus to the Layouts button.
  const layouts = page.getByRole('button', { name: 'Layouts' })
  await layouts.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  for (const key of ['Tab', 'Shift+Tab'])
    for (let i = 0; i < 10; i++) {
      await page.keyboard.press(key)
      expect(await inDialog(page)).toBe(true)
    }
  const close = page.locator('#modal [data-action=close]')
  const save = page.getByRole('button', { name: 'Save current' })
  await save.focus()
  await page.keyboard.press('Tab')
  await expect(close).toBeFocused()
  await page.keyboard.press('Shift+Tab')
  await expect(save).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(layouts).toBeFocused()

  // The close event runs a task after the dialog shuts. Focus moved on before then stays put,
  // so a quick Tab or a busy main thread never sends the next Enter back to Layouts.
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  const kept = await page.evaluate(async () => {
    const modal = document.querySelector<HTMLDialogElement>('#modal')
    const next = document.querySelector<HTMLElement>('[data-action=menu]')
    if (!modal || !next) throw new Error('missing the dialog or the menu')
    const closed = new Promise((done) => modal.addEventListener('close', done, { once: true }))
    modal.close()
    next.focus()
    await closed
    await new Promise((done) => setTimeout(done))
    return document.activeElement?.getAttribute('data-action')
  })
  expect(kept).toBe('menu')

  // A dialog opened from the menu returns focus to the menu button, not to the page.
  const menu = page.getByRole('button', { name: 'Menu' })
  await menu.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Picture settings' }).focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  await page.getByRole('button', { name: 'Done' }).focus()
  await page.keyboard.press('Tab')
  expect(await inDialog(page)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(menu).toBeFocused()

  // #44 #58 W S step the throttle, the arrows still answer, A D set direction.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  const throttle = page.locator('#power')
  const forward = page.getByRole('button', { name: 'Forward' })
  const reverse = page.getByRole('button', { name: 'Reverse' })
  await page.keyboard.press('s')
  await page.keyboard.press('s')
  const start = Number(await throttle.inputValue())
  await page.keyboard.press('w')
  await page.keyboard.press('w')
  await expect(throttle).toHaveValue(String(start + 10))
  await page.keyboard.press('s')
  await expect(throttle).toHaveValue(String(start + 5))
  await page.keyboard.press('ArrowUp')
  await expect(throttle).toHaveValue(String(start + 10))
  await page.keyboard.press('a')
  await expect(reverse).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('d')
  await expect(forward).toHaveAttribute('aria-pressed', 'true')
  // Typing in a text field never drives the train.
  await layouts.click()
  await save.click()
  await page.locator('input[name=name]').pressSequentially(' wasd')
  await page.keyboard.press('Escape')
  await expect(throttle).toHaveValue(String(start + 10))

  // #72 Choosing Golden hour from the keyboard leaves focus on Time of day, not on the page.
  const time = page.getByRole('button', { name: 'Time of day' })
  await time.focus()
  await page.keyboard.press('Enter')
  await page.getByRole('button', { name: 'Golden hour' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#popover')).toBeHidden()
  await expect(time).toBeFocused()
  expect(await page.evaluate(() => (window.trestle.game as unknown as { time: number }).time)).toBe(1)

  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeVisible()
  // In Build, W A S leave the train alone.
  for (const key of ['w', 'a', 's', 'w']) await page.keyboard.press(key)
  // With focus on a top-bar control, Enter opens that control and the scene stays untouched.
  await page.keyboard.press('3')
  const before = await pieces(page)
  await time.focus()
  await page.keyboard.press('Enter')
  await expect(page.locator('#popover')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(time).toBeFocused()
  expect(await pieces(page)).toBe(before)
  expect(await editor(page)).toMatchObject({ keyboard: false })

  // From the page itself, the first Enter only shows the crosshair; the next uses the tool there.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Enter')
  expect(await editor(page)).toMatchObject({ keyboard: true })
  await idle(page)
  expect(await pieces(page)).toBe(before)
  // Enter selects a piece that stands under the crosshair, so look at open ground first.
  const open = await page.evaluate(() => {
    type Spot = { x: number; z: number }
    const { game } = window.trestle as unknown as {
      game: {
        layout: { width: number; depth: number; pieces: Spot[] }
        field: { at(x: number, z: number, of?: Float32Array): number; rail: Float32Array }
        rig: { center(p: unknown): void }
        camera: { position: { constructor: new (x: number, y: number, z: number) => unknown } }
      }
    }
    const { layout, field } = game
    let best = { x: 0, z: 0, room: 0 }
    for (let x = 40 - layout.width / 2; x < layout.width / 2 - 40; x += 4)
      for (let z = 40 - layout.depth / 2; z < layout.depth / 2 - 40; z += 4) {
        if (field.at(x, z) < 6) continue
        const near = layout.pieces.map((p) => Math.hypot(p.x - x, p.z - z))
        const room = Math.min(field.at(x, z, field.rail), ...near)
        if (room > best.room) best = { x, z, room }
      }
    game.rig.center(new game.camera.position.constructor(best.x, field.at(best.x, best.z), best.z))
    return best
  })
  const away = () =>
    page.evaluate(({ x, z }) => {
      const { game } = window.trestle as unknown as {
        game: { ground(x: number, y: number): { x: number; z: number } | undefined }
      }
      const p = game.ground(innerWidth / 2, innerHeight / 2)
      return p ? Math.hypot(p.x - x, p.z - z) : Infinity
    }, open)
  await expect.poll(away, { timeout: 45_000 }).toBeLessThan(1)
  await expect(page.locator('#editor-chip')).toHaveText(/^Place /, { timeout: 45_000 })
  await page.keyboard.press('Enter')
  await idle(page)
  expect(await pieces(page)).toBe(before + 1)
  // Moving focus onto a control puts the crosshair away, so a later Enter starts over.
  await time.focus()
  expect(await editor(page)).toMatchObject({ keyboard: false })
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('Enter')
  await idle(page)
  expect(await pieces(page)).toBe(before + 1)

  // Run returns to the controller as WASD left it.
  await page.getByRole('button', { name: 'Run trains' }).click()
  await expect(throttle).toHaveValue(String(start + 10))
  await expect(forward).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})

test('hidden controls keep a way back (#70) and a saved name keeps one entry (#71)', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  // #70 Hiding from the keyboard hands focus to a Show controls button of at least 44 px.
  const restore = page.getByRole('button', { name: 'Show controls' })
  const top = page.locator('#top')
  const hide = page.getByRole('button', { name: 'Hide controls', exact: true })
  await expect(restore).toBeHidden()
  await hide.focus()
  await page.keyboard.press('Enter')
  await expect(top).toBeHidden()
  await expect(restore).toBeVisible()
  await expect(restore).toBeFocused()
  const box = await restore.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

  // It fades once nothing moves, and keys, the mouse and touch each bring it back.
  const resting = () => restore.evaluate((b) => b.classList.contains('resting'))
  const rest = () => restore.evaluate((b) => b.classList.add('resting'))
  await expect.poll(resting, { timeout: 9000 }).toBe(true)
  await expect(restore).toHaveCSS('opacity', '0')
  await page.keyboard.press('Shift')
  expect(await resting()).toBe(false)
  await rest()
  await page.mouse.move(200, 200)
  expect(await resting()).toBe(false)
  await rest()
  await page.evaluate(() => window.dispatchEvent(new Event('touchstart')))
  expect(await resting()).toBe(false)
  await expect(top).toBeHidden()

  // The way back works from the keyboard and returns focus to the strip, and by tap.
  await restore.focus()
  await page.keyboard.press('Enter')
  await expect(top).toBeVisible()
  await expect(restore).toBeHidden()
  await expect(hide).toBeFocused()
  await page.keyboard.press('h')
  await expect(top).toBeHidden()
  await restore.click()
  await expect(top).toBeVisible()

  // #71 Saving again under the open layout's name updates it in place.
  const dialog = page.locator('#modal[open]')
  const name = page.locator('input[name=name]')
  const saveAs = async (title: string) => {
    await page.getByRole('button', { name: 'Layouts' }).click()
    await page.getByRole('button', { name: 'Save current' }).click()
    await name.fill(title)
    await page.locator('#modal button[type=submit]').click()
  }
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)

  // A layout with no saved record of its own, here a built-in, asks before replacing one.
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=builtin][data-id="wintertal"]').click()
  await expect(dialog).toBeHidden({ timeout: 60000 })
  await saveAs('valley line')
  await expect(page.getByRole('heading', { name: 'Replace saved layout?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(name).toHaveValue('valley line')
  await name.fill('Valley line')
  await page.locator('#modal button[type=submit]').click()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(dialog).toBeHidden()
  await noticed(page, 'Replaced Valley line')
  expect(await saved(page)).toBe(1)
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)

  // A new name renames the open saved layout, as before; on a layout without a record of its
  // own, a new name is a new entry.
  await saveAs('Winter line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=builtin][data-id="lichtensee"]').click()
  await expect(dialog).toBeHidden({ timeout: 60000 })
  await saveAs('Lake line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(2)
  expect(errors).toEqual([])
})
