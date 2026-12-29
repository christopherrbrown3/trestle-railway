import type { Page } from '@playwright/test'
import { expect, frames, test } from './fixture.ts'

// Laurel Gap as a player meets it: its card, its trains, its cab and its tray, and trains of
// either country on both boards. Two tests, so WebKit's slow software graphics can share them
// between two shards. The log shows where their time goes.
const clock =
  (began = Date.now()) =>
  (step: string) =>
    console.log(`    ${((Date.now() - began) / 1000).toFixed(0)} s · ${step}`)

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

test('the Northern takes the Alpen Express round Lichtensee', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  test.setTimeout(420_000)
  await expect(page.locator('#loading')).toBeHidden()
  // The Northern leads the Alpen Express round Lichtensee, with its tender.
  const at = clock()
  await relead(page, 'Alpen Express', /Northern/)
  expect((await places(page))[0].vehicles.slice(0, 3)).toEqual([
    'northern',
    'northerntender',
    'coach',
  ])
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  at('the engine is swapped')
  await allMove(page)
  at('it runs')
  expect(errors).toEqual([])
})

test('Laurel Gap opens and runs, with its own trains and a Swiss engine', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  test.setTimeout(480_000)
  await expect(page.locator('#loading')).toBeHidden()
  const at = clock()
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=builtin][data-id="laurelgap"]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 300_000 })
  await expect(page.locator('#world')).toHaveText('Laurel Gap')
  at('Laurel Gap is open')
  await allMove(page)
  at('both trains run')
  await page.getByRole('button', { name: 'Camera' }).click()
  await page.getByRole('button', { name: /^Driver/ }).click()
  await frames(page, 3)
  expect(await page.evaluate(() => window.trestle.game.view)).toBe('cab')
  at('the cab is drawn')

  // The tray opens on the valley's own scenery, and a Swiss engine takes the Limited.
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await expect(
    page.getByRole('group', { name: 'Scenery theme' }).getByRole('button', { name: 'Appalachian' }),
  ).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await relead(page, 'Laurel Gap Limited', /Electric/)
  expect((await places(page))[0].vehicles.slice(0, 2)).toEqual(['electric', 'daycoach'])
  at('the engine is swapped')
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await allMove(page)
  at('it runs')
  expect(errors).toEqual([])
})
