import type { Page } from '@playwright/test'
import { encodeLayout } from '../src/library/index.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The lead engine's voice on the desk (plan D5 and 4.4): the horn reads Whistle on steam,
// and the Bell pedal, on key N, shows only for an engine that carries a bell.

test.setTimeout(240_000)

async function importBoard(page: Page, layout: Layout) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: `${layout.name}.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(layout)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.locator('#world')).toHaveText(layout.name)
}

/** Lichtensee with a Northern leading the first train and a wide-cab diesel the second. */
function bells() {
  const layout = { ...lichtensee(), name: 'Bells on Lichtensee', version: 2 as const }
  const [first] = layout.trains
  first.vehicles = ['northern', 'northerntender', 'daycoach']
  delete first.route
  layout.trains.push({
    ...first,
    id: 'r2',
    name: 'Coal drag',
    vehicles: ['widecab', 'hopper'],
    cursor: { track: 'platform-road', s: 5, dir: 1 },
    speed: 0,
    throttle: 0,
  })
  return layout
}

type Audio = { enabled: boolean; bell: boolean; voiceNodes: number }
const audio = (page: Page) =>
  page.evaluate(() => {
    const { enabled, bell, voiceNodes } = (window.trestle.game as unknown as { audio: Audio }).audio
    return { enabled, bell, voiceNodes }
  })

test('the Bell pedal and key N ring the bell of an engine that has one, beside its whistle', async ({
  page,
  errors,
}) => {
  const bell = page.locator('[data-action=bell]')
  const horn = page.locator('[data-action=horn]')
  const sound = page.getByRole('button', { name: 'Sound', exact: true })
  const brake = page.getByRole('button', { name: 'Brake', exact: true })

  // The Swiss electric on Lichtensee: a horn and no bell, and key N does nothing.
  await expect(page.locator('#loading')).toBeHidden()
  await expect(horn).toHaveAccessibleName('Horn')
  await expect(bell).toBeHidden()
  await page.getByLabel('Model railway').click()
  await page.keyboard.press('n')
  expect(await audio(page)).toMatchObject({ enabled: false, bell: false })

  // A Northern leads the first train and a wide-cab diesel the second.
  const layout = bells()
  await importBoard(page, layout)
  await frames(page, 4)
  // Count the whistle steam each press asks for (T8's Railway.whistle).
  await page.evaluate(() => {
    const game = window.trestle.game as unknown as { whistle(): void; whistles: number }
    const blow = game.whistle.bind(game)
    game.whistles = 0
    game.whistle = () => {
      game.whistles++
      blow()
    }
  })
  const whistles = () =>
    page.evaluate(() => (window.trestle.game as unknown as { whistles: number }).whistles)

  // Steam: the horn reads Whistle and the Bell pedal sits beside it.
  await expect(horn).toHaveAccessibleName('Whistle')
  await expect(horn).toHaveText('Whistle')
  await expect(bell).toBeVisible()
  await expect(bell).toHaveAttribute('aria-pressed', 'false')
  const pedals = await page
    .locator('#desk .pedal')
    .evaluateAll((all) => all.map((p) => p.getAttribute('data-action')))
  expect(pedals.slice(-2), 'the Bell pedal comes straight after the horn').toEqual(['horn', 'bell'])

  // Key N rings the bell and turns sound on, as the horn does; B still works the brakes.
  await page.getByLabel('Model railway').click()
  await page.keyboard.press('n')
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  expect(await audio(page)).toMatchObject({ enabled: true, bell: true })
  await frames(page, 6)
  const ringing = await audio(page)
  expect(ringing.voiceNodes).toBeGreaterThan(0)
  expect(ringing.voiceNodes).toBeLessThanOrEqual(48)
  const braked = await brake.getAttribute('aria-pressed')
  await page.keyboard.press('b')
  await expect(brake).not.toHaveAttribute('aria-pressed', braked ?? 'false')
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await page.keyboard.press('n')
  await expect(bell).toHaveAttribute('aria-pressed', 'false')

  // The pedal rings it too, and muting stops it.
  await bell.click()
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await expect(bell).toHaveAttribute('aria-pressed', 'false')
  expect(await audio(page)).toMatchObject({ enabled: false, bell: false })

  // The whistle blows steam from the Northern as well as sounding.
  expect(await whistles()).toBe(0)
  await horn.click()
  await expect.poll(whistles).toBe(1)

  // The wide-cab diesel: a Horn with a bell. Choosing it stops the Northern's bell.
  await bell.click()
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Trains and switches', exact: true }).click()
  await page.locator('[data-action="train-1"]').click()
  await expect(page.locator('#locomotive')).toHaveText('Coal drag')
  await expect(horn).toHaveAccessibleName('Horn')
  await expect(bell).toBeVisible()
  await expect(bell).toHaveAttribute('aria-pressed', 'false')
  expect((await audio(page)).bell).toBe(false)
  // Hand the keys back to the page without tapping the scene, which would pick a train.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('n')
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('#locomotive')).toHaveText('Coal drag')
  await horn.click()
  await frames(page, 4)
  expect((await audio(page)).voiceNodes).toBeLessThanOrEqual(48)
  expect(await whistles(), 'a diesel horn blows no steam').toBe(1)

  expect(errors, 'the console stayed clean').toEqual([])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 })

  // Every control on the desk and in its corners, measured where it is drawn: each is a
  // whole 44 px target inside the viewport and the desk, and none covers another.
  const crowded = (page: Page) =>
    page.evaluate(() => {
      const view = { w: innerWidth, h: innerHeight }
      const desk = (document.querySelector('#desk') as HTMLElement).getBoundingClientRect()
      const controls = [...document.querySelectorAll<HTMLElement>('#desk button, #ride > .corner')]
        .filter((b) => b.getClientRects().length)
        .map((b) => ({
          name: b.getAttribute('aria-label') ?? '',
          r: b.getBoundingClientRect(),
          inDesk: !!b.closest('#desk'),
        }))
      const faults: string[] = []
      for (const { name, r, inDesk } of controls) {
        if (r.width < 43.99 || r.height < 43.99) faults.push(`${name} is ${r.width}x${r.height}`)
        if (r.left < -0.5 || r.top < -0.5 || r.right > view.w + 0.5 || r.bottom > view.h + 0.5)
          faults.push(`${name} leaves the viewport`)
        if (inDesk && (r.left < desk.left - 0.5 || r.right > desk.right + 0.5))
          faults.push(`${name} leaves the desk`)
      }
      for (const [i, a] of controls.entries())
        for (const b of controls.slice(i + 1)) {
          const x = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
          const y = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
          if (x > 0.5 && y > 0.5) faults.push(`${a.name} covers ${b.name}`)
        }
      const power = (document.querySelector('#power') as HTMLElement).getBoundingClientRect()
      if (power.width < 64) faults.push(`the throttle is ${power.width} px wide`)
      return faults
    })
  const sizes: [number, number][] = [
    [320, 568],
    [360, 740],
    [390, 844],
    [844, 390],
  ]
  async function fits(page: Page, what: string) {
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height })
      // Layout only: two animation frames settle it without waiting on the renderer.
      await page.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      )
      expect(await crowded(page), `${what} at ${width} x ${height}`).toEqual([])
    }
  }

  test('the desk fits every control at 44 px with or without the Bell pedal', async ({
    page,
    errors,
  }) => {
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true)
    await expect(page.locator('#loading')).toBeHidden()
    await page.evaluate(() => document.fonts.ready.then(() => true))
    await expect(page.locator('[data-action=bell]')).toBeHidden()
    await fits(page, 'the Swiss electric')
    await page.setViewportSize({ width: 390, height: 844 })
    await importBoard(page, bells())
    await expect(page.locator('[data-action=bell]')).toBeVisible()
    await fits(page, 'the Northern')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Trains and switches', exact: true }).click()
    await page.locator('[data-action="train-1"]').click()
    await expect(page.locator('#locomotive')).toHaveText('Coal drag')
    await page.keyboard.press('Escape')
    await fits(page, 'the wide-cab')
    expect(errors, 'the console stayed clean').toEqual([])
  })
})
