import type { Page } from '@playwright/test'
import { expect, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; keep the budget scoped to this file.
test.setTimeout(180_000)
// The guide has to read the same on a phone and on a desktop.
test.use({ viewport: { width: 540, height: 960 } })

/** The Controls list exactly as the dialog renders it, each key beside its note. */
const guide: [string, string][] = [
  ['Drag', 'Orbit or look around the cab'],
  ['Pinch or scroll', 'Zoom the lens'],
  ['Two fingers or Shift + drag', 'Pan in overview or close-up'],
  ['1 Follow', 'Chase the train from behind'],
  ['2 Driver’s cab', 'Ride along in the cab'],
  ['3 Trackside', 'Watch the train go by'],
  ['4 Overview', 'Look down on the whole layout'],
  ['5 Close-up', 'Study the details up close'],
  ['C', 'Cycle through the cameras'],
  ['W S · ↑ ↓', 'Adjust throttle'],
  ['A D · ← →', 'Reverse or forward'],
  ['Space', 'Pause or resume'],
  ['B', 'Apply or release brakes'],
  ['Q', 'Sound the horn or whistle'],
  ['N', 'Ring the bell, on engines that carry one'],
  ['L', 'Headlights on or off'],
  ['M', 'Sound on or off'],
  ['P', 'Save a clean photograph'],
  ['H · Esc', 'Hide or restore controls'],
]

const listed = (page: Page) =>
  page
    .locator('#modal dl > div')
    .evaluateAll((rows) =>
      rows.map((row) => [
        row.querySelector('dt')?.textContent ?? '',
        row.querySelector('dd')?.textContent ?? '',
      ]),
    )

/** Nothing in the open dialog may cross sideways or spill past its edges. */
const fits = (page: Page) =>
  page.locator('#modal').evaluate((dialog) => {
    const box = dialog.getBoundingClientRect()
    const clipped = dialog.scrollWidth > dialog.clientWidth + 1
    const crossed = [...dialog.querySelectorAll('dl > div')].some((row) => {
      const key = row.querySelector('dt')?.getBoundingClientRect()
      const note = row.querySelector('dd')?.getBoundingClientRect()
      return !!key && !!note && (key.right > note.left + 0.5 || note.right > box.right + 0.5)
    })
    return { clipped, crossed }
  })

test('the Controls guide is one legible list and the documented keys answer', async ({
  page,
  errors,
}) => {
  // Keys are held until the loading sheet clears.
  await expect(page.locator('#loading')).toBeHidden()
  // ? opens the guide; every camera sits visibly beside its number.
  await page.keyboard.press('?')
  await expect(page.locator('#modal h2')).toHaveText('Controls')
  expect(await listed(page)).toEqual(guide)
  // The guide names how to choose a train, what a ground tap does and how the keys wake.
  const tail = page.locator('#modal > p:not([hidden])')
  await expect(tail).toContainText('Trains and switches')
  await expect(tail).toContainText('Tap a train to drive it')
  await expect(tail).toContainText('Close this dialog and tap the scene')
  // Nothing overlaps or truncates at phone width.
  const phone = await fits(page)
  expect(phone.clipped, 'the dialog never clips sideways').toBe(false)
  expect(phone.crossed, 'keys and notes never cross').toBe(false)

  await page.keyboard.press('Escape')
  await expect(page.locator('#modal')).toBeHidden()

  // Tap the scene first so no control holds the focus, the way the guide advises.
  await page.getByLabel('Model railway').click()
  // Space pauses and resumes.
  await page.keyboard.press('Space')
  await expect(page.locator('#desk')).toHaveClass(/paused/)
  await page.keyboard.press('Space')
  await expect(page.locator('#desk')).not.toHaveClass(/paused/)
  // ArrowUp lifts the throttle five points.
  const throttle = page.getByRole('slider', { name: /throttle/i })
  const idle = Number(await throttle.inputValue())
  const lifted = String(Math.min(100, idle + 5))
  await page.keyboard.press('ArrowUp')
  await expect(throttle).toHaveValue(lifted)
  await expect(page.locator('#setting')).toHaveText(`${lifted}%`)
  // 1–5 move the lens for real and the corner names the view.
  const view = () => page.evaluate(() => window.trestle.game.view)
  const lens = page.locator('#ride [data-action="cameras"]')
  await page.keyboard.press('2')
  await expect.poll(view).toBe('cab')
  await expect(lens).toContainText('Driver’s cab')
  await page.keyboard.press('3')
  await expect.poll(view).toBe('trackside')
  await expect(lens).toContainText('Trackside')
  await page.keyboard.press('4')
  await expect.poll(view).toBe('overview')
  await page.keyboard.press('5')
  await expect.poll(view).toBe('macro')
  await page.keyboard.press('1')
  await expect.poll(view).toBe('follow')
  // The corner the guide names shows the train it drives.
  const choose = page.locator('#ride [data-action="dispatch"]')
  await expect(choose).toHaveAttribute('aria-label', 'Trains and switches')
  await expect(choose.locator('#locomotive')).toHaveText('Alpen Express')

  // The same list, unclipped, on a desktop.
  await page.setViewportSize({ width: 1920, height: 1080 })
  await page.keyboard.press('?')
  expect(await listed(page)).toEqual(guide)
  const desk = await fits(page)
  expect(desk.clipped, 'the dialog never clips sideways').toBe(false)
  expect(desk.crossed, 'keys and notes never cross').toBe(false)
  await page.keyboard.press('Escape')
  await expect(page.locator('#modal')).toBeHidden()

  expect(errors, 'the console stayed clean').toEqual([])
})
