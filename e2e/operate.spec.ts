import { expect, frames, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; keep the budget scoped to this file.
test.setTimeout(180_000)

test('the operating desk runs the railway through accessible controls', async ({ page, probe }) => {
  const errors: string[] = []
  const fetched: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  page.on('request', (request) => fetched.push(request.url()))

  await page.goto(probe)
  const origin = new URL(page.url()).origin
  const canvas = page.getByLabel('Model railway')
  await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 90_000 })
  await expect(page.locator('#loading')).toBeHidden()

  // Pause halts the running train and the desk offers Resume in its place.
  const pause = page.getByRole('button', { name: 'Pause', exact: true })
  const where = () => page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)
  const before = await where()
  await expect.poll(where).not.toBe(before)
  await pause.click()
  await expect(page.locator('#desk')).toHaveClass(/paused/)
  await expect(page.getByRole('button', { name: 'Resume', exact: true })).toBeVisible()
  // The scene keeps drawing while the train stands still.
  const held = await where()
  await frames(page, 3)
  expect(await where()).toBe(held)
  await page.getByRole('button', { name: 'Resume', exact: true }).click()
  await expect(page.locator('#desk')).not.toHaveClass(/paused/)
  await expect(pause).toBeVisible()
  await expect.poll(where).not.toBe(held)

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

  // Headlights toggle from whatever the consist shipped with.
  const lights = page.getByRole('button', { name: 'Headlights', exact: true })
  const lit = (await lights.getAttribute('aria-pressed')) === 'true'
  await lights.click()
  await expect(lights).toHaveAttribute('aria-pressed', String(!lit))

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
  await page.keyboard.press('Escape')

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

  // Hiding the desk; a tap on the scene brings it back. The wrapper has no box of its
  // own (its children are fixed), so watch a real control inside it instead.
  const brand = page.getByRole('button', { name: 'Layouts', exact: true })
  await page.getByRole('button', { name: 'Hide controls', exact: true }).click()
  await expect(brand).toBeHidden()
  await canvas.click()
  await expect(brand).toBeVisible()

  // Every request stayed on the local preview and the train really pulled its models.
  const stray = fetched.filter(
    (url) => !url.startsWith(origin) && !url.startsWith('data:') && !url.startsWith('blob:'),
  )
  expect(stray, 'requests left the local preview').toEqual([])
  expect(fetched.some((url) => url.includes('/stock/electric.glb'))).toBe(true)
  expect(fetched.some((url) => url.includes('/materials/'))).toBe(true)
  expect(errors, 'the console stayed clean').toEqual([])
})
