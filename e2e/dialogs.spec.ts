import type { Page } from '@playwright/test'
import { expect, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; one load serves every dialog and size.
test.setTimeout(240_000)
// At the fixture's quarter density a hairline rule rounds up to 4 px and every list grows.
test.use({ deviceScaleFactor: 1 })

/** The playtest's desktop window, its portrait window, and a short landscape phone. */
const sizes = [
  { width: 1324, height: 810 },
  { width: 540, height: 960 },
  { width: 844, height: 390 },
]

const dialog = (page: Page) => page.locator('#modal[open]')

/** Where the open dialog and its pinned actions sit, and whether it says there is more. */
const measure = (page: Page) =>
  page.evaluate(() => {
    const d = document.querySelector('#modal') as HTMLDialogElement
    const box = d.getBoundingClientRect()
    const foot = d.querySelector('.collection footer, .consist footer')?.getBoundingClientRect()
    const cue = d.querySelector('.more') as HTMLElement
    return {
      inWindow: box.top >= 0 && box.left >= 0 && box.bottom <= innerHeight && box.right <= innerWidth,
      scrolls: d.scrollHeight - d.clientHeight - d.scrollTop > 4,
      cued: getComputedStyle(cue).visibility === 'visible',
      actionsInView: !foot || (foot.top >= box.top && foot.bottom <= box.bottom + 0.5),
    }
  })

/**
 * At every size the open dialog lies inside the window with its actions in view, and either
 * shows everything or says there is more until it is scrolled to the end.
 */
async function fits(page: Page, name: string, whole: boolean[] = []) {
  for (const [i, size] of sizes.entries()) {
    const at = `${name} at ${size.width}x${size.height}`
    await page.setViewportSize(size)
    await dialog(page).evaluate((d) => {
      d.scrollTop = 0
    })
    // The cue follows a resize on the next frame.
    await expect
      .poll(async () => {
        const m = await measure(page)
        return m.cued === m.scrolls
      }, at)
      .toBe(true)
    const top = await measure(page)
    expect(top, at).toMatchObject({ inWindow: true, actionsInView: true })
    if (whole[i]) expect(top.scrolls, `${at} shows everything`).toBe(false)
    if (!top.scrolls) continue
    await dialog(page).evaluate((d) => {
      d.scrollTop = d.scrollHeight
    })
    await expect.poll(async () => (await measure(page)).cued, `${at} scrolled to the end`).toBe(false)
  }
  await page.setViewportSize({ width: 960, height: 680 })
}

async function fromMenu(page: Page, item: string) {
  await page.getByRole('button', { name: 'Menu' }).click()
  await page.locator(`#popover [data-action=${item}]`).click()
  await expect(dialog(page)).toBeVisible()
}

const close = async (page: Page) => {
  await page.keyboard.press('Escape')
  await expect(dialog(page)).toBeHidden()
}

test('every dialog fits the window or shows there is more (#167, #169)', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  await expect(page.locator('#loading')).toBeHidden()
  // Only layout is under test, so the railway behind the dialogs stops after this frame.
  await page.evaluate(() => {
    window.requestAnimationFrame = () => 0
  })

  // The controls guide shows its footnote and version line without scrolling on both reports.
  await fromMenu(page, 'help')
  await expect(dialog(page).locator('dl.keys > div', { hasText: 'Space' })).toContainText(
    'Pause or resume',
  )
  await fits(page, 'Controls', [true, true])
  await close(page)

  for (const item of ['about', 'settings', 'save']) {
    await fromMenu(page, item)
    await fits(page, item)
    await close(page)
  }

  await page.getByRole('button', { name: 'Layouts' }).click()
  await expect(page.locator('#modal .gallery').first()).toBeVisible()
  await fits(page, 'Layouts')
  await close(page)

  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await fromMenu(page, 'help')
  await fits(page, 'Building', [true, true])
  await close(page)

  await page.getByRole('button', { name: /^Trains/ }).click()
  await page.getByRole('button', { name: 'Choose the next train' }).click()
  await expect(dialog(page)).toBeVisible()
  await fits(page, 'New train')
  await close(page)

  expect(errors).toEqual([])
})
