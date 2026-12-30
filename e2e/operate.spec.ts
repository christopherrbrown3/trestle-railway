import { expect, frames, noticed, test } from './fixture.ts'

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

  // Braking cuts power and closes the throttle, so releasing the brake alone cannot drive
  // the train away. Opening the throttle again releases an applied brake.
  const brake = page.getByRole('button', { name: 'Brake', exact: true })
  await brake.click()
  await expect(brake).toHaveAttribute('aria-pressed', 'true')
  await expect(throttle).toHaveValue('0')
  await expect(page.locator('#setting')).toHaveText('0%')
  await brake.click()
  await expect(brake).toHaveAttribute('aria-pressed', 'false')
  await expect(throttle).toHaveValue('0')
  await brake.click()
  await throttle.press('ArrowUp')
  await expect(brake).toHaveAttribute('aria-pressed', 'false')
  await expect(throttle).toHaveValue('1')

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

test('the railway waits unseen behind the loading sheet and starts once it has gone', async ({
  page,
  probe,
}) => {
  // Watch every frame while the sheet is up: the controls stay out of sight and the
  // train holds its place, so nobody reads a speed or loses a train they cannot see.
  await page.addInitScript(() => {
    const seen = { exposed: 0, held: [] as number[] }
    Object.assign(window, { startup: seen })
    const watch = () => {
      const sheet = document.querySelector<HTMLElement>('#loading')
      const app = document.querySelector<HTMLElement>('#app')
      if (sheet && !sheet.hidden && app?.firstElementChild) {
        if (getComputedStyle(app).visibility !== 'hidden') seen.exposed += 1
        if ('trestle' in window) seen.held.push(window.trestle.game.layout.trains[0].cursor.s)
      }
      requestAnimationFrame(watch)
    }
    requestAnimationFrame(watch)
  })
  await page.goto(probe)
  const canvas = page.getByLabel('Model railway')
  await expect(canvas).toHaveAttribute('data-ready', 'true', { timeout: 90_000 })
  await expect(page.locator('#loading')).toBeHidden()
  const seen = await page.evaluate(
    () => (window as unknown as { startup: { exposed: number; held: number[] } }).startup,
  )
  expect(seen.exposed, 'controls showed through the sheet').toBe(0)
  expect(seen.held.length).toBeGreaterThan(0)
  expect(new Set(seen.held).size, 'the train moved behind the sheet').toBe(1)
  // Then it runs by itself, without a jump and without anyone pressing Resume.
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  const where = () => page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)
  await expect.poll(where).not.toBe(seen.held[0])
  expect(Math.abs((await where()) - seen.held[0])).toBeLessThan(10)
})

test('a different layout opens running in its own light, not paused from the last', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  const time = page.getByRole('button', { name: 'Time of day', exact: true })
  await time.click()
  await page.locator('#popover [data-action="hour-2"]').click()
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(page.locator('#desk')).toHaveClass(/paused/)

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('#modal [data-choice=builtin][data-id=wintertal]').click()
  await expect(page.locator('#world')).toHaveText('Wintertal', { timeout: 120_000 })
  await expect(page.locator('#desk')).not.toHaveClass(/paused/)
  // #46 Sound was off on Lichtensee. It stays off, and the arrival message says so
  // and how to turn it on, so a silent layout is never a mystery.
  await expect(page.getByRole('button', { name: 'Sound', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  await noticed(page, 'Wintertal is ready. Sound is off. Tap the speaker to turn it on.')
  await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  const where = () => page.evaluate(() => window.trestle.game.layout.trains[0].cursor.s)
  const start = await where()
  await expect.poll(where).not.toBe(start)
  // Wintertal opens at dusk, whatever light Lichtensee was left in.
  await time.click()
  await expect(page.locator('#popover [data-action="hour-1"]')).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  expect(errors).toEqual([])
})

test('Close-up goes along with the train, and Follow is with a train as soon as it is chosen', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  type Spot = { x: number; y: number; z: number }
  /** How far the driven engine is from where the lens looks, and how far it has gone. */
  const lens = () =>
    page.evaluate(() => {
      const { game } = window.trestle as unknown as {
        game: {
          active: string
          rig: { subject: Spot }
          table: {
            fleet: {
              train: { id: string }
              distance: number
              cars: { body: { getWorldPosition(to: unknown): Spot } }[]
            }[]
          }
          camera: { position: { clone(): unknown } }
        }
      }
      const stock = game.table.fleet.find(({ train }) => train.id === game.active)
      if (!stock) throw new Error('No train')
      const engine = stock.cars[0].body.getWorldPosition(game.camera.position.clone())
      const { subject } = game.rig
      const off = Math.hypot(engine.x - subject.x, engine.y - subject.y, engine.z - subject.z)
      return { off, gone: stock.distance }
    })
  await page.getByRole('button', { name: 'Camera', exact: true }).click()
  await page.locator('#popover [data-action="view-4"]').click()
  const { gone } = await lens()
  await expect
    .poll(async () => Math.abs((await lens()).gone - gone), { timeout: 60_000 })
    .toBeGreaterThan(15)
  expect((await lens()).off).toBeLessThan(8)

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('#modal [data-choice=builtin][data-id=wintertal]').click()
  await expect(page.locator('#world')).toHaveText('Wintertal', { timeout: 120_000 })
  await page.getByRole('button', { name: /Trains and switches/ }).click()
  await page.locator('#popover [data-action="train-1"]').click()
  await frames(page, 1)
  expect((await lens()).off).toBeLessThan(20)
  expect(errors).toEqual([])
})
