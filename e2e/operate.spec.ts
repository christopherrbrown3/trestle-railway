import { expect, test } from '@playwright/test'

test('the operating desk runs the railway through accessible controls', async ({ page }) => {
  const errors: string[] = []
  const fetched: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', (request) => fetched.push(request.url()))

  await page.goto('/')
  const origin = new URL(page.url()).origin
  const canvas = page.getByLabel('Model railway')
  await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 30_000 })
  await expect(page.locator('#loading')).toBeHidden()

  // Pause halts the running train and the desk offers Resume in its place.
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  await pause.click()
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(pause).toBeVisible()

  // The throttle fader answers the keyboard like any native slider.
  const throttle = page.getByRole('slider', { name: /throttle/i })
  await expect(throttle).toBeEditable()
  const idle = Number(await throttle.inputValue())
  for (let i = 0; i < 3; i += 1) await throttle.press('ArrowUp')
  await expect(throttle).toHaveValue(String(idle + 3))
  await expect(page.locator('#setting')).toHaveText(`${idle + 3}%`)
  for (let i = 0; i < 3; i += 1) await throttle.press('ArrowDown')
  await expect(throttle).toHaveValue(String(idle))

  // Brakes bite, then release. Throttle input already cleared any applied brake.
  const brake = page.getByRole('button', { name: 'Brake', exact: true })
  await brake.click()
  await expect(brake).toHaveAttribute('aria-pressed', 'true')
  await brake.click()
  await expect(brake).toHaveAttribute('aria-pressed', 'false')

  // The reverser swaps the pressed direction.
  const reverse = page.getByRole('button', { name: 'Reverse', exact: true })
  const forward = page.getByRole('button', { name: 'Forward', exact: true })
  await reverse.click()
  await expect(reverse).toHaveAttribute('aria-pressed', 'true')
  await expect(forward).toHaveAttribute('aria-pressed', 'false')
  await forward.click()
  await expect(forward).toHaveAttribute('aria-pressed', 'true')
  await expect(reverse).toHaveAttribute('aria-pressed', 'false')

  // Headlights toggle from whatever the consist shipped with.
  const lights = page.getByRole('button', { name: 'Headlights', exact: true })
  const lit = (await lights.getAttribute('aria-pressed')) === 'true'
  await lights.click()
  await expect(lights).toHaveAttribute('aria-pressed', String(!lit))
  await lights.click()
  await expect(lights).toHaveAttribute('aria-pressed', String(lit))

  // Sound waits for a gesture; the horn keeps the soundscape alive.
  const sound = page.getByRole('button', { name: 'Sound', exact: true })
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Horn', exact: true }).click()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')

  // Time of day is remembered between openings of the desk popover.
  const time = page.getByRole('button', { name: 'Time of day', exact: true })
  await time.click()
  const night = page.locator('#popover [data-action="hour-2"]')
  await expect(night).toContainText('Night')
  await night.click()
  await expect(page.locator('#popover')).toBeHidden()
  await time.click()
  await expect(night).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#popover [data-action="hour-0"]')).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await page.keyboard.press('Escape')
  await expect(page.locator('#popover')).toBeHidden()

  // The camera corner names the active lens and switches on demand.
  const camera = page.getByRole('button', { name: 'Camera', exact: true })
  await expect(camera).toContainText('Follow')
  await camera.click()
  await page.locator('#popover [data-action="view-1"]').click()
  await expect(page.locator('#popover')).toBeHidden()
  await expect(camera).toContainText('Driver’s cab')
  await camera.click()
  await page.locator('#popover [data-action="view-0"]').click()
  await expect(camera).toContainText('Follow')

  // Hiding the desk; a tap on the scene brings it back.
  await page.getByRole('button', { name: 'Hide controls', exact: true }).click()
  await expect(page.locator('#instruments')).toBeHidden()
  await canvas.click()
  await expect(page.locator('#instruments')).toBeVisible()

  // Every request stayed on the local preview and the train really pulled its models.
  const stray = fetched.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  expect(stray, 'requests left the local preview').toEqual([])
  expect(fetched.some((url) => url.includes('/stock/electric.glb'))).toBe(true)
  expect(fetched.some((url) => url.includes('/materials/'))).toBe(true)
  expect(errors, 'the console stayed clean').toEqual([])
})
