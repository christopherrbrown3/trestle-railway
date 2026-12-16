import type { Page } from '@playwright/test'
import { expect, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; keep the budget scoped to this file.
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

test('#69 every dialog keeps Tab inside and gives focus back to its opener', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const dialog = page.locator('#modal[open]')
  const layouts = page.getByRole('button', { name: 'Layouts' })
  await layouts.focus()
  await page.keyboard.press('Enter')
  await expect(dialog).toBeVisible()
  // Well past Save current, the last control, and round again in both directions.
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Tab')
    expect(await inDialog(page)).toBe(true)
  }
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press('Shift+Tab')
    expect(await inDialog(page)).toBe(true)
  }
  // Tab past Save current, the last control, wraps to Close at the top, and back again.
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
  expect(errors).toEqual([])
})

test('#72 Enter acts on the focused control and never on an untargeted scene object', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  // Choosing Golden hour from the keyboard leaves focus on Time of day, not on the page.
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
  expect(errors).toEqual([])
})

test('#70 hidden controls keep a way back that returns with keys, mouse and touch', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const restore = page.getByRole('button', { name: 'Show controls' })
  const top = page.locator('#top')
  await expect(restore).toBeHidden()
  await page.getByRole('button', { name: 'Hide controls', exact: true }).focus()
  await page.keyboard.press('Enter')
  await expect(top).toBeHidden()
  await expect(restore).toBeVisible()
  // Hiding from the keyboard hands focus to the way back, which stays visible while focused.
  await expect(restore).toBeFocused()
  const box = await restore.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())

  // It fades once nothing moves, and each kind of activity brings it back.
  const resting = () => restore.evaluate((b) => b.classList.contains('resting'))
  for (const wake of [
    () => page.keyboard.press('Shift'),
    () => page.mouse.move(200, 200),
    () => page.evaluate(() => window.dispatchEvent(new Event('touchstart'))),
  ]) {
    await expect.poll(resting, { timeout: 9000 }).toBe(true)
    await expect(restore).toHaveCSS('opacity', '0')
    await wake()
    expect(await resting()).toBe(false)
  }
  await expect(top).toBeHidden()

  // The way back works from the keyboard and returns focus to the strip.
  await restore.focus()
  await page.keyboard.press('Enter')
  await expect(top).toBeVisible()
  await expect(restore).toBeHidden()
  await expect(page.getByRole('button', { name: 'Hide controls', exact: true })).toBeFocused()

  // And by tap: hide with H, then tap the corner button.
  await page.keyboard.press('h')
  await expect(top).toBeHidden()
  await restore.click()
  await expect(top).toBeVisible()
  expect(errors).toEqual([])
})

test('#71 saving under the open name updates in place and another saved name asks first', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const dialog = page.locator('#modal[open]')
  const name = page.locator('input[name=name]')
  const saveAs = async (title?: string) => {
    await page.getByRole('button', { name: 'Layouts' }).click()
    await page.getByRole('button', { name: 'Save current' }).click()
    if (title) await name.fill(title)
    await page.locator('#modal button[type=submit]').click()
  }
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)

  // After a reload the table holds a fresh layout, so the same name asks before replacing.
  await page.reload()
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
  await saveAs('Valley line')
  await expect(page.getByRole('heading', { name: 'Replace saved layout?' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused()
  await page.getByRole('button', { name: 'Back' }).click()
  await expect(name).toHaveValue('Valley line')
  await page.locator('#modal button[type=submit]').click()
  await page.getByRole('button', { name: 'Replace', exact: true }).click()
  await expect(dialog).toBeHidden()
  await expect(page.locator('#notice')).toHaveText('Replaced Valley line')
  expect(await saved(page)).toBe(1)
  await saveAs('Valley line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(1)

  // A new name is a new entry.
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=builtin][data-id="wintertal"]').click()
  await expect(dialog).toBeHidden({ timeout: 60000 })
  await saveAs('Winter line')
  await expect(dialog).toBeHidden()
  expect(await saved(page)).toBe(2)
  expect(errors).toEqual([])
})

test('W S raise and lower the throttle, A D set direction, and Build ignores them', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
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
  // The arrows still answer beside WASD.
  await page.keyboard.press('ArrowUp')
  await expect(throttle).toHaveValue(String(start + 10))
  await page.keyboard.press('a')
  await expect(reverse).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('d')
  await expect(forward).toHaveAttribute('aria-pressed', 'true')

  // Typing in a text field never drives the train.
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.getByRole('button', { name: 'Save current' }).click()
  await page.locator('input[name=name]').pressSequentially(' wasd')
  await page.keyboard.press('Escape')
  await expect(throttle).toHaveValue(String(start + 10))

  // In Build, W A S leave the train alone; the controller keeps its setting for Run.
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeVisible()
  for (const key of ['w', 'a', 's', 'w']) await page.keyboard.press(key)
  await page.getByRole('button', { name: 'Run trains' }).click()
  await expect(throttle).toHaveValue(String(start + 10))
  await expect(forward).toHaveAttribute('aria-pressed', 'true')
  expect(errors).toEqual([])
})
