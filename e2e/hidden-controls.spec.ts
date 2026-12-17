import type { Page } from '@playwright/test'
import { expect, noticed, notices, test } from './fixture.ts'

// #60 Every way of hiding the controls shows a way back, and Esc, H, a click, a tap and the
// Show controls button each bring them back without a reload. One railway load for the file,
// since CI's budget is tight: the phone checks resize the same page.
test.setTimeout(300_000)
test.use({ hasTouch: true })

type Restore = 'Escape' | 'h' | 'click' | 'tap' | 'button'
type Path = {
  name: string
  /** Hide the controls this way. */
  hide: (page: Page) => Promise<void>
  /** What the player sees that leads back: the notice and the Show controls button, or the open dialog. */
  hint: (page: Page) => Promise<void>
  restores: Restore[]
}

const pieces = (page: Page) => page.evaluate(() => window.trestle.game.layout.pieces.length)
const crosshair = (page: Page) =>
  page.evaluate(() => (window.trestle.editor as unknown as { keyboard: boolean }).keyboard)

/** A spot on the scene clear of the controls, the dialog and the Show controls button. */
function scene(page: Page) {
  const size = page.viewportSize() ?? { width: 960, height: 680 }
  return { x: Math.round(size.width * 0.72), y: Math.round(size.height * 0.45) }
}

/** Notices logged before the current step hid the controls. */
let before = 0
const hidden = async (page: Page) => {
  // The notice hides itself after a few seconds, which a busy software renderer can spend
  // before this check, so read it from the log of notices shown since the step began.
  await noticed(page, /^Controls hidden/, before)
  await expect(page.getByRole('button', { name: 'Show controls' })).toBeVisible()
}

async function restore(page: Page, how: Restore) {
  const spot = scene(page)
  if (how === 'click') await page.mouse.click(spot.x, spot.y)
  else if (how === 'tap') await page.touchscreen.tap(spot.x, spot.y)
  else if (how === 'button') await page.getByRole('button', { name: 'Show controls' }).click()
  else await page.keyboard.press(how)
}

async function check(page: Page, path: Path) {
  const top = page.locator('#top')
  for (const how of path.restores) {
    await test.step(`${path.name}, then ${how}`, async () => {
      before = (await notices(page)).length
      await path.hide(page)
      await expect(top).toBeHidden()
      await path.hint(page)
      await restore(page, how)
      await expect(top).toBeVisible()
      await expect(page.getByRole('button', { name: 'Show controls' })).toBeHidden()
      await expect(page.locator('#modal[open]')).toBeHidden()
    })
  }
}

const menu = async (page: Page, tap = false) => {
  const open = page.getByRole('button', { name: 'Menu', exact: true })
  await (tap ? open.tap() : open.click())
  return page.locator('#popover')
}

test('every way of hiding the controls leads back on desktop, touch and portrait (#60)', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const all: Restore[] = ['Escape', 'h', 'click', 'tap', 'button']
  // Esc, H and a tap for every path; the click and the button once each are enough elsewhere.
  const core: Restore[] = ['Escape', 'h', 'tap']
  const paths: Path[] = [
    {
      name: 'H',
      hide: (p) => p.keyboard.press('h'),
      hint: hidden,
      restores: all,
    },
    {
      name: 'the Hide controls button',
      hide: (p) => p.getByRole('button', { name: 'Hide controls', exact: true }).click(),
      hint: hidden,
      restores: core,
    },
    {
      name: 'Menu, Hide controls',
      hide: async (p) => (await menu(p)).getByRole('button', { name: 'Hide controls' }).click(),
      hint: hidden,
      restores: core,
    },
    {
      // A live dialog sets the controls aside beside the picture; its own buttons lead back.
      name: 'Menu, Picture settings',
      hide: async (p) =>
        (await menu(p)).getByRole('button', { name: 'Picture settings' }).dispatchEvent('click'),
      hint: (p) => expect(p.getByRole('button', { name: 'Done' })).toBeVisible(),
      restores: ['Escape', 'h', 'click', 'tap'],
    },
  ]
  for (const path of paths) await check(page, path)

  // In Build the editor used to take Esc (to put the crosshair away) and the press on the
  // scene (to use the tool), so neither brought the controls back.
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await expect(page.getByRole('toolbar', { name: 'Build tools' })).toBeVisible()
  const before = await pieces(page)
  await check(page, {
    name: 'H in Build with the crosshair showing',
    hide: async (p) => {
      await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
      if (!(await crosshair(p))) await p.keyboard.press('Enter')
      expect(await crosshair(p)).toBe(true)
      await p.keyboard.press('h')
    },
    hint: hidden,
    restores: all,
  })
  // Nothing was built by the presses that brought the controls back.
  expect(await pieces(page)).toBe(before)
  await page.getByRole('button', { name: 'Run trains' }).click()

  // A portrait phone keeps Hide controls in the menu.
  await page.setViewportSize({ width: 540, height: 960 })
  await check(page, {
    name: 'Menu, Hide controls by touch on a portrait phone',
    hide: async (p) => (await menu(p, true)).getByRole('button', { name: 'Hide controls' }).tap(),
    hint: hidden,
    restores: ['tap', 'Escape', 'h', 'button'],
  })
  expect(errors).toEqual([])
})
