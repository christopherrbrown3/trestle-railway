import type { Page } from '@playwright/test'
import { expect, frames, noticed, notices, recordNotices, test } from './fixture.ts'

// Software graphics can need minutes of wall clock; keep the budget scoped to this file.
test.setTimeout(180_000)

type Running = {
  active: string
  layout: { trains: { id: string; name: string; cursor: unknown }[] }
  graph: { sample(cursor: unknown): { position: { x: number; y: number; z: number } } }
  camera: { position: { constructor: new (x: number, y: number, z: number) => unknown } }
  project(p: unknown): { x: number; y: number }
}

/** Where a train that is not being driven shows on screen, at the height of its bodywork. */
const other = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as Running
    const train = game.layout.trains.find((t) => t.id !== game.active)
    if (!train) throw new Error('needs a second train')
    const nose = game.graph.sample(train.cursor).position
    const p = game.project(new game.camera.position.constructor(nose.x, nose.y + 1.7, nose.z))
    return { id: train.id, name: train.name, x: Math.round(p.x), y: Math.round(p.y) }
  })

test('tapping a train drives it, and hidden controls say how to come back', async ({
  page,
  errors,
}) => {
  await expect(page.locator('#loading')).toBeHidden()
  await page.getByRole('button', { name: 'Layouts' }).click()
  await page.locator('[data-choice=builtin][data-id="wintertal"]').click()
  await expect(page.locator('#modal[open]')).toBeHidden({ timeout: 60000 })
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('button', { name: 'Camera' }).click()
  await page.getByRole('button', { name: /^Overview/ }).click()
  // Wait for the camera to settle over the board before aiming at the parked train. The
  // flight takes a second of animation, which software graphics on CI stretch to many more.
  await expect
    .poll(
      async () => {
        const a = await other(page)
        await frames(page, 2)
        const b = await other(page)
        return Math.hypot(a.x - b.x, a.y - b.y)
      },
      { timeout: 90_000 },
    )
    .toBeLessThan(1)
  const target = await other(page)
  let seen = (await notices(page)).length
  await page.mouse.click(target.x, target.y)
  await noticed(page, `Driving ${target.name}`, seen)
  expect(await page.evaluate(() => (window.trestle.game as unknown as Running).active)).toBe(
    target.id,
  )
  await expect(page.getByRole('button', { name: 'Trains and switches' })).toContainText(target.name)

  // Hiding the controls leaves a short note on how to bring them back.
  const desk = page.getByRole('region', { name: 'Train controller' })
  seen = (await notices(page)).length
  await page.keyboard.press('h')
  await expect(desk).toBeHidden()
  await noticed(page, /Tap the scene, or press H or Esc/, seen)
  await page.keyboard.press('Escape')
  await expect(desk).toBeVisible()
  await expect(page.locator('#notice')).toBeHidden()
  expect(errors).toEqual([])
})

test('a device that cannot play sound says so once, and the horn stays quiet after', async ({
  page,
  probe,
}) => {
  await page.addInitScript(() => {
    AudioContext.prototype.resume = () =>
      Promise.reject(new DOMException('Failed to start the audio device', 'NotAllowedError'))
  })
  await recordNotices(page)
  await page.goto(probe)
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90000 })
  await expect(page.locator('#loading')).toBeHidden()
  const horn = page.getByRole('button', { name: 'Horn', exact: true })
  const before = (await notices(page)).length
  await horn.click()
  await noticed(page, 'Sound is not available on this device. The railway runs silently.', before)
  // A second horn adds no message, however long the first one stayed up.
  const once = (await notices(page)).length
  await horn.click()
  await frames(page, 3)
  expect((await notices(page)).slice(once)).toEqual([])
  // The speaker is an explicit request, so it reports again.
  await page.getByRole('button', { name: 'Sound', exact: true }).click()
  await noticed(page, /Sound is not available/, once)
})

test('every Track control stays on screen on a phone', async ({ page, errors }) => {
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Track/ }).click()
  for (const [width, height] of [
    [540, 1096],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height })
    const spill = await page.locator('.ed-tray').evaluate((tray) => {
      const box = tray.getBoundingClientRect()
      return [...tray.querySelectorAll('.ed-row > *')]
        .map((c) => ({
          label: c.getAttribute('aria-label') ?? c.textContent,
          r: c.getBoundingClientRect(),
        }))
        .filter(
          ({ r }) => r.left < box.left - 0.5 || r.right > box.right + 0.5 || r.right > innerWidth,
        )
        .map(({ label }) => label)
    })
    expect(spill, `${width} px`).toEqual([])
    await expect(page.getByRole('button', { name: 'More height' })).toBeInViewport({ ratio: 1 })
  }
  expect(errors).toEqual([])
})

test('a lost graphics context reconnects and the railway carries on', async ({ page, errors }) => {
  await expect(page.locator('#loading')).toBeHidden()
  type Lose = { loseContext(): void; restoreContext(): void }
  await page.evaluate(() => {
    const { film } = window.trestle.game as unknown as {
      film: { renderer: { getContext(): WebGL2RenderingContext } }
    }
    const lose = film.renderer.getContext().getExtension('WEBGL_lose_context') as Lose
    Object.assign(window, { lose })
    lose.loseContext()
  })
  await expect(page.locator('#loading')).toBeVisible()
  await expect(page.locator('#loading p')).toHaveText('Reconnecting to the graphics card…')
  await page.evaluate(() => (window as unknown as { lose: Lose }).lose.restoreContext())
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.getByRole('region', { name: 'Train controller' })).toBeVisible()
  await frames(page, 3)
  expect(errors).toEqual([])
})

/** Swap the engine of a train on the board the way a player does, then run the railway again. */
async function relead(page: Page, train: string, engine: RegExp) {
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Trains/ }).click()
  await page.getByRole('button', { name: `Select ${train}` }).click()
  await page.getByRole('button', { name: 'Edit train' }).click()
  const dialog = page.locator('#modal')
  for (const lead of [/Electric/, /Diesel/, /Northern/, /Wide-cab/])
    await expect(dialog.getByRole('radio', { name: lead })).toBeVisible()
  await dialog.getByRole('radio', { name: engine }).click()
  await dialog.getByRole('button', { name: 'Save train' }).click()
  await expect(dialog).toBeHidden({ timeout: 60_000 })
  await expect
    .poll(() => page.evaluate(() => window.trestle.editor.session.busy), { timeout: 60_000 })
    .toBe(false)
}

/** Each train's vehicles and how far its nose has moved from where it stood `from`. */
const places = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as {
      layout: { trains: { vehicles: string[]; speed: number; cursor: unknown }[] }
      graph: { sample(cursor: unknown): { position: { x: number; z: number } } }
    }
    return game.layout.trains.map(({ vehicles, speed, cursor }) => {
      const { x, z } = game.graph.sample(cursor).position
      return { vehicles, speed, x, z }
    })
  })

/** Wait until every train on the board has moved a metre. */
async function allMove(page: Page) {
  const from = await places(page)
  await expect
    .poll(
      async () =>
        (await places(page)).every((t, i) => Math.hypot(t.x - from[i].x, t.z - from[i].z) > 1),
      { timeout: 90_000 },
    )
    .toBe(true)
}

// The whole of the release in one visit, so WebKit's software graphics load each board once.
test('Laurel Gap opens and runs, and trains of either country run on both boards', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  test.setTimeout(420_000)
  await expect(page.locator('#loading')).toBeHidden()
  // The Northern leads the Alpen Express round Lichtensee, with its tender.
  await relead(page, 'Alpen Express', /Northern/)
  expect((await places(page))[0].vehicles.slice(0, 3)).toEqual([
    'northern',
    'northerntender',
    'coach',
  ])
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await allMove(page)

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=builtin][data-id="laurelgap"]').click()
  await page.getByRole('button', { name: 'Discard changes' }).click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 120_000 })
  await expect(page.locator('#world')).toHaveText('Laurel Gap')
  await allMove(page)
  await page.getByRole('button', { name: 'Camera' }).click()
  await page.getByRole('button', { name: /^Driver/ }).click()
  await frames(page, 3)
  expect(await page.evaluate(() => window.trestle.game.view)).toBe('cab')

  // The tray opens on the valley's own scenery, and a Swiss engine takes the Limited.
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await expect(
    page.getByRole('group', { name: 'Scenery theme' }).getByRole('button', { name: 'Appalachian' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await relead(page, 'Laurel Gap Limited', /Electric/)
  expect((await places(page))[0].vehicles.slice(0, 2)).toEqual(['electric', 'daycoach'])
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await allMove(page)
  expect(errors).toEqual([])
})
