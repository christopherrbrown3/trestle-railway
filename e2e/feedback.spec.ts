import type { Page } from '@playwright/test'
import { encodeLayout } from '../src/library/index.ts'
import { RailGraph, switchLocked } from '../src/rail/index.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import { expect, frames, noticed, notices, recordNotices, test } from './fixture.ts'

// Coarse pointers get wider controls, leaving less room for the layout name.
test.use({ hasTouch: true })
test.setTimeout(180_000)

/** The railway's own clock in simulated seconds. It restarts when another layout opens. */
const clock = (page: Page) =>
  page.evaluate(() => (window.trestle.game as unknown as { clock: number }).clock)

/** The layout button, the mode switch and the utilities sit side by side inside the window. */
async function topBar(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height })
  return page.evaluate(() => {
    const box = (selector: string) => {
      const r = (document.querySelector(selector) as HTMLElement).getBoundingClientRect()
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }
    }
    type Box = ReturnType<typeof box>
    const apart = (a: Box, b: Box) =>
      a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1
    const name = document.querySelector('#world') as HTMLElement
    const button = name.closest('button') as HTMLButtonElement
    const brand = box('.brand')
    return {
      text: name.textContent,
      shown: name.clientWidth,
      needed: name.scrollWidth,
      markup: name.childElementCount,
      titles: [name.title, button.title, button.getAttribute('aria-label') ?? ''],
      clear:
        apart(brand, box('.modes')) &&
        apart(brand, box('.utils')) &&
        apart(box('.modes'), box('.utils')),
      inside:
        brand.left >= -1 && brand.right <= innerWidth + 1 && box('.utils').right <= innerWidth + 1,
    }
  })
}

test('feedback: a long name stays safe, a muted horn says so, an occupied switch explains itself', async ({
  page,
  probe,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text())
  })
  // Headless audio still runs; route it through a silent gain so a test run makes no sound.
  await page.addInitScript(() => {
    const connect = AudioNode.prototype.connect as (...args: unknown[]) => unknown
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (args[0] !== this.context.destination) return connect.apply(this, args)
      const silent = this.context.createGain()
      silent.gain.value = 0
      connect.call(silent, this.context.destination)
      connect.call(this, silent, ...args.slice(1))
      return this.context.destination
    } as typeof AudioNode.prototype.connect
  })
  await recordNotices(page)
  await page.goto(probe)
  await expect(page.getByLabel('Model railway')).toHaveAttribute('data-ready', 'true', {
    timeout: 90_000,
  })
  await expect(page.locator('#loading')).toBeHidden()

  // #51 The horn turns sound on from mute and says so on screen, from the button and from Q.
  const sound = page.getByRole('button', { name: 'Sound', exact: true })
  const notice = page.locator('#notice')
  const throttle = page.locator('#power')
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  let seen = (await notices(page)).length
  await page.getByRole('button', { name: 'Horn', exact: true }).click()
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await noticed(page, /horn|sound/i, seen)
  await sound.click()
  await expect(sound).toHaveAttribute('aria-pressed', 'false')
  await expect(notice).toBeHidden()
  const power = await throttle.inputValue()
  seen = (await notices(page)).length
  await page.keyboard.press('q')
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await noticed(page, /horn|sound/i, seen)
  await expect(throttle).toHaveValue(power)

  // Leave the switch list open for several simulated seconds, so its refresh is scheduled
  // late on this layout's clock. The next layout's clock starts again from zero.
  const dispatch = page.getByRole('button', { name: 'Trains and switches', exact: true })
  const popover = page.locator('#popover')
  await dispatch.click()
  await expect(popover).toBeVisible()
  const opened = await clock(page)
  await expect.poll(() => clock(page), { timeout: 45_000 }).toBeGreaterThan(Math.max(5, opened + 1))
  const stale = await clock(page)
  await page.keyboard.press('Escape')
  await expect(popover).toBeHidden()

  // A saved Lichtensee standing 5 m onto the platform road, its coaches still over Home,
  // under a full-length name with markup in it, opened through the real file chooser.
  const board = lichtensee()
  const name = 'Lichtensee & Home <signal> '.padEnd(120, 'A')
  board.name = name
  Object.assign(board.trains[0], {
    cursor: { track: 'platform-road', s: 5, dir: 1 },
    throttle: 0,
    speed: 0,
  })
  expect(switchLocked(new RailGraph(board.network), board.trains, 'home')).toBe(true)
  seen = (await notices(page)).length
  await page.locator('[data-action=layouts]').click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'locked.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })

  // #46 Sound stays on in the next layout and the arrival message says so. The scene
  // itself starts fresh: the last layout's horn timer no longer holds the new one back.
  await expect(sound).toHaveAttribute('aria-pressed', 'true')
  await noticed(page, /Sound is on\.$/, seen)
  const hornTimer = () =>
    page.evaluate(
      () =>
        (window.trestle.game as unknown as { audio: { stage?: { hornTime: number } } }).audio.stage
          ?.hornTime,
    )
  expect(await hornTimer()).toBe(-1)

  // #49 A long custom name stays whole and plain text, is cut safely and can be read in full.
  for (const [width, height] of [
    [390, 844],
    [540, 960],
  ]) {
    const bar = await topBar(page, width, height)
    expect(bar.text).toBe(name)
    expect(bar.markup, 'name rendered as markup').toBe(0)
    expect(
      bar.titles.some((title) => title.includes(name)),
      'full name available',
    ).toBe(true)
    expect(bar.shown).toBeGreaterThan(0)
    expect(bar.clear && bar.inside, `long name overlaps at ${width}px`).toBe(true)
  }

  // #48 Home is locked and explains why the moment the list opens, not a refresh later.
  await dispatch.click()
  const first = await page.evaluate(() => {
    const row = [...document.querySelectorAll<HTMLButtonElement>('#popover [data-point]')].find((r) =>
      r.textContent?.includes('Home'),
    )
    return {
      found: !!row,
      disabled: !!row?.disabled,
      text: row?.textContent ?? '',
      clock: (window.trestle.game as unknown as { clock: number }).clock,
    }
  })
  expect(first.clock, 'the list opened before the old refresh time').toBeLessThan(stale)
  expect(first.found).toBe(true)
  expect(first.disabled, `Home offered while occupied: ${first.text}`).toBe(true)
  expect(first.text).toMatch(/train/i)
  const home = page.locator('#popover [data-point]').filter({ hasText: 'Home' })
  const route = () => page.evaluate(() => window.trestle.game.layout.network.switches.home)
  // The interlocking holds while the train stands over the points.
  await frames(page, 3)
  await expect(home).toBeDisabled()
  expect(await route()).toBe('platform-road')
  await page.keyboard.press('Escape')

  // Drive off. Once the last coach clears, Home unlocks and its route changes.
  await throttle.fill('100')
  await dispatch.click()
  await expect(home).toBeEnabled({ timeout: 60_000 })
  const before = await home.textContent()
  await home.click()
  await expect.poll(route).not.toBe('platform-road')
  await expect(home).not.toHaveText(before ?? '')
  await expect(home).toContainText('Route')
  expect(errors, 'the console stayed clean').toEqual([])
})

test.describe('at phone pixel density', () => {
  // The other specs draw at a quarter pixel density to keep software WebGL quick. WebKit then
  // snaps every 1 px border to a whole device pixel, 4 CSS px, which no real screen does.
  test.use({ deviceScaleFactor: 2 })

  test('feedback: the longest built-in layout name fits the top bar at phone widths', async ({
    page,
    probe,
  }) => {
    await page.goto(probe)
    await expect(page.locator('#loading')).toBeHidden({ timeout: 90_000 })
    // #49 The old bar fit at 390 and 540 but clipped the title on either side of 390.
    await page.evaluate(() => document.fonts.ready.then(() => true))
    for (const [width, height] of [
      [540, 960],
      [412, 915],
      [396, 844],
      [375, 812],
      [360, 800],
      [390, 844],
    ]) {
      const bar = await topBar(page, width, height)
      expect(bar.text).toBe('Lichtensee')
      expect(bar.shown, `name has room at ${width}px`).toBeGreaterThan(0)
      expect(bar.needed, `name truncated at ${width}px`).toBeLessThanOrEqual(bar.shown + 1)
      expect(bar.clear && bar.inside, `top bar overlaps at ${width}px`).toBe(true)
    }
  })
})
