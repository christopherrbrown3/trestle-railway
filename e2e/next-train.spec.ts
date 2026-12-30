import type { Page } from '@playwright/test'
import { expect, test } from './fixture.ts'

const trains = (page: Page) => page.evaluate(() => JSON.stringify(window.trestle.game.layout.trains))
const tray = (page: Page) => page.locator('.ed-tray')
const dialog = (page: Page) => page.locator('#modal[open]')

/** Paint and fit of the open assembly dialog, read on its first frame. */
const looks = (page: Page) =>
  page.evaluate(() => {
    const d = document.querySelector('#modal') as HTMLDialogElement
    const alpha = (c: string) => Number(c.match(/rgba?\(([^)]+)\)/)?.[1].split(',')[3] ?? 1)
    const form = d.querySelector('.consist') as HTMLElement
    const legends = [...d.querySelectorAll('legend, .field span, h2')].map(
      (e) => getComputedStyle(e).color,
    )
    return {
      background: alpha(getComputedStyle(d).backgroundColor),
      opacity: Number(getComputedStyle(d).opacity),
      clipped: d.scrollWidth > d.clientWidth + 1 || form.scrollWidth > form.clientWidth + 1,
      right: d.getBoundingClientRect().right <= innerWidth,
      legends,
    }
  })

async function openLayout(page: Page, choice: string) {
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator(choice).click()
  await expect(dialog(page)).toBeHidden({ timeout: 60000 })
  if (!(await page.getByRole('toolbar', { name: 'Build tools' }).isVisible()))
    await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Trains/ }).click()
}

test.describe.configure({ timeout: 240000 })

test('the Trains tray names the next train, lists real ones and starts afresh per layout', async ({
  page,
  errors,
}) => {
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Trains/ }).click()
  const before = await trains(page)
  await expect(tray(page)).toContainText('Next train to place')
  // The next design starts as a copy of the train being driven, named apart from it.
  await expect(tray(page).locator('.ed-consist strong')).toHaveText('Alpen Express 2')
  await expect(tray(page).getByRole('group', { name: 'Trains on this layout' })).toContainText(
    'Alpen Express',
  )

  // One rule writes every length (#175), so the tray and the train editor agree to the digit.
  const long = (await tray(page).locator('.ed-consist').innerText()).match(/[\d.]+ m\b/)?.[0]
  expect(long).toMatch(/^\d+\.\d m$/)

  // The template dialog is solid from its first frame and fits a phone.
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Choose the next train' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'New train' })).toBeVisible()
  await expect(dialog(page).getByLabel('Name')).toHaveValue('Alpen Express 2')
  await expect(dialog(page)).toContainText(`· ${long} ·`)
  const first = await looks(page)
  expect(first).toMatchObject({ background: 1, opacity: 1, clipped: false, right: true })
  for (const color of first.legends) expect(color).not.toBe('rgb(255, 255, 255)')
  await dialog(page)
    .getByRole('radio', { name: /Diesel/ })
    .click()
  await dialog(page).getByLabel('Name').fill('Timber run')
  await dialog(page).getByRole('button', { name: 'Add train' }).click()
  await expect(dialog(page)).toBeHidden()
  await page.setViewportSize({ width: 960, height: 680 })
  await expect(tray(page).locator('.ed-consist strong')).toHaveText('Timber run')
  expect(await trains(page), 'choosing a design places nothing').toBe(before)

  // Reopening starts from the chosen design; cancelling keeps it.
  await page.getByRole('button', { name: 'Choose the next train' }).click()
  await expect(dialog(page).getByLabel('Name')).toHaveValue('Timber run')
  await expect(dialog(page).getByRole('radio', { name: /Diesel/ })).toHaveAttribute(
    'aria-checked',
    'true',
  )
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(tray(page).locator('.ed-consist strong')).toHaveText('Timber run')

  // A listed train opens its inspector; saving it unchanged is not an edit.
  await page.getByRole('button', { name: 'Select Alpen Express' }).click()
  await expect(tray(page).locator('.ed-head h3')).toHaveText('Alpen Express')
  await page.getByRole('button', { name: 'Edit train' }).click()
  await expect(dialog(page).getByRole('heading', { name: 'Edit train' })).toBeVisible()
  expect((await looks(page)).background).toBe(1)
  await dialog(page).getByRole('button', { name: 'Save train' }).click()
  await expect(dialog(page)).toBeHidden()
  await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled()
  expect(await trains(page)).toBe(before)

  // Another layout starts from its own train and lists only its own trains.
  await openLayout(page, '[data-choice=builtin][data-id="wintertal"]')
  await expect(tray(page).locator('.ed-consist strong')).toHaveText('Wintertal Local 2')
  await expect(tray(page).locator('.ed-consist small').last()).toContainText('diesel')
  const winter = tray(page).getByRole('group', { name: 'Trains on this layout' })
  await expect(winter).toContainText('Wintertal Local')
  await expect(winter).not.toContainText('Alpen Express')

  // An empty board offers circuits that come with a train, lists none and starts plain.
  await openLayout(page, '[data-choice=blank]')
  await expect(tray(page)).toContainText('Start with a circuit')
  await expect(tray(page).locator('.ed-consist strong')).toHaveText('Valley local')
  await expect(tray(page).getByRole('group', { name: 'Trains on this layout' })).toHaveCount(0)
  expect(await page.evaluate(() => window.trestle.game.layout.trains.length)).toBe(0)
  expect(errors).toEqual([])
})
