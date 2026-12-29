import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { SCENERY } from '../src/editor/scenery.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout, FORMAT_1, parseLayout } from '../src/library/index.ts'
import type { Track } from '../src/rail/index.ts'
import { STOCK } from '../src/rail/types.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import { type Layout, objects } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// Layout format 2 and the expansion vocabulary. Layouts that 1.1.2 exported open and run, a
// format 2 board survives export and a reload, and the production build offers all of it.

test.setTimeout(240_000)

const fixture = (name: string) =>
  fileURLToPath(new URL(`../test/fixtures/format1/${name}`, import.meta.url))

/** The live layout in the browser-test build. */
const live = (page: Page) =>
  page.evaluate(
    () => JSON.parse(JSON.stringify(window.trestle.game.layout)) as unknown,
  ) as Promise<Layout>

async function importFile(page: Page, file: string | { name: string; buffer: Buffer }) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles(
    typeof file === 'string' ? file : { ...file, mimeType: 'application/json' },
  )
}

for (const name of ['lichtensee.json', 'wintertal.json', 'blank.json', 'built.json']) {
  test(`a layout exported by 1.1.2 (${name}) imports through the Layouts dialog and runs`, async ({
    page,
    errors,
  }) => {
    const expected = parseLayout(readFileSync(fixture(name), 'utf8'))
    await importFile(page, fixture(name))
    await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
    await expect.poll(async () => (await live(page)).name).toBe(expected.name)
    const layout = await live(page)
    expect(layout.version).toBe(1)
    expect(layout.network).toEqual(expected.network)
    expect(layout.pieces.length).toBe(expected.pieces.length)
    await frames(page, 4)
    // A train that was moving when it was saved carries on along the track.
    const moving = expected.trains.findIndex((t) => t.speed > 0)
    if (moving >= 0) {
      const where = async () => JSON.stringify((await live(page)).trains[moving].cursor)
      const start = await where()
      await expect.poll(where, { timeout: 60_000 }).not.toBe(start)
    }
    expect(errors).toEqual([])
  })
}

test('laying track on an imported standard-gauge board keeps its gauge through undo and redo', async ({
  page,
  errors,
}) => {
  const board: Layout = { ...emptyLayout('Main line'), version: 2, gauge: 'standard' }
  await importFile(page, { name: 'standard.json', buffer: Buffer.from(encodeLayout(board)) })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect.poll(async () => (await live(page)).gauge).toBe('standard')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Track/ }).click()
  await frames(page, 8)
  await page.mouse.move(350, 320)
  await page.mouse.down()
  await page.mouse.move(610, 320, { steps: 6 })
  await expect(page.locator('#editor-chip')).toContainText(' m')
  await page.mouse.up()
  const tracks = async () => (await live(page)).network.tracks
  await expect.poll(tracks).toHaveLength(1)
  const laid = await tracks()
  await page.keyboard.press('ControlOrMeta+z')
  await expect.poll(tracks).toHaveLength(0)
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await expect.poll(tracks).toEqual(laid)
  expect((await live(page)).gauge).toBe('standard')
  expect(errors).toEqual([])
})

/** A standard-gauge Appalachian board: an oval with a steel bridge, a Swiss train and two stand-ins. */
function steelBoard(): Layout {
  const layout: Layout = {
    ...emptyLayout('Steel crossing'),
    version: 2,
    land: 'appalachian',
    gauge: 'standard',
  }
  const loop = addRailTemplate(layout, 'oval')
  const train = placeTrain(layout, loop.spawn)
  const span = layout.network.tracks.find((t) => !t.c1 && t.id !== train.cursor.track) as Track
  Object.assign(span, { structure: 'bridge', style: 'steel' })
  for (const [i, kind] of (['depot', 'camphouse'] as const).entries())
    layout.pieces.push({
      id: `p${i}`,
      kind,
      x: -30 + 50 * i,
      z: 0,
      yaw: 0,
      scale: 1,
      lift: 0,
      seed: i,
    })
  return layout
}

test('a standard-gauge board with a steel bridge is exported, reloaded and imported unchanged', async ({
  page,
  errors,
}) => {
  const board = steelBoard()
  await importFile(page, { name: 'steel.json', buffer: Buffer.from(encodeLayout(board)) })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect.poll(async () => (await live(page)).name).toBe('Steel crossing')
  await frames(page, 4)

  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export current', exact: true }).click()
  const text = readFileSync((await (await download).path()) as string, 'utf8')
  const exported = parseLayout(text)
  expect(
    text.startsWith('{"version":2,"name":"Steel crossing","land":"appalachian","gauge":"standard",'),
  ).toBe(true)
  expect(exported.network).toEqual(board.network)
  expect(exported.pieces).toEqual(board.pieces)
  expect(exported.network.tracks.filter((t) => t.style).map((t) => t.style)).toEqual(['steel'])

  await page.reload()
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  await importFile(page, { name: 'Steel crossing.json', buffer: Buffer.from(text) })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect.poll(async () => (await live(page)).name).toBe('Steel crossing')
  const reopened = await live(page)
  expect([reopened.version, reopened.land, reopened.gauge]).toEqual([2, 'appalachian', 'standard'])
  expect(reopened.network).toEqual(exported.network)
  expect(reopened.pieces).toEqual(exported.pieces)
  await frames(page, 4)
  expect(errors).toEqual([])
})

/** A plain board whose train is led by the Northern, which came with the Appalachian expansion. */
function steamBoard(): Layout {
  const layout: Layout = { ...emptyLayout('Steam special'), version: 2 }
  const loop = addRailTemplate(layout, 'oval')
  placeTrain(layout, loop.spawn, { vehicles: ['northern', 'northerntender'] })
  return layout
}

test('the production build offers the expansion and opens layouts old and new', {
  tag: '@smoke',
}, async ({ page }) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  // Production draws without the browser-test build's pacing, so move to a light blank board
  // before working the controls under software rendering.
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=blank]').click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })

  // The scenery tray offers every kind, theme by theme, and the consist dialog every vehicle.
  await page.getByRole('button', { name: /^Scenery/ }).click()
  const kinds = () =>
    page
      .locator('[data-action^=ed-kind-]')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('data-action')?.slice(8)))
  expect((await kinds()).sort()).toEqual([...FORMAT_1.kinds].sort())
  await page
    .getByRole('group', { name: 'Scenery theme' })
    .getByRole('button', { name: 'Appalachian' })
    .click()
  const appalachian = objects.filter((k) => ['appalachian', 'shared'].includes(SCENERY[k].theme))
  expect((await kinds()).sort()).toEqual([...appalachian].sort())
  await page.getByRole('button', { name: /^Trains/ }).click()
  await page.locator('[data-action=ed-consist]').click()
  const offered = (choice: string) =>
    page
      .locator(`#modal [data-choice=${choice}]`)
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('data-kind')))
  await expect(page.locator('#modal [data-choice=add]').first()).toBeVisible()
  // The tender comes with its engine, so it has no button of its own.
  expect(await offered('add')).toEqual(Object.keys(STOCK).filter((v) => v !== 'northerntender'))
  expect(await offered('lead')).toEqual(['electric', 'diesel', 'northern', 'widecab'])
  await page.keyboard.press('Escape')
  await expect(page.locator('#modal')).toBeHidden()

  // A format 2 file with the expansion's stock opens.
  await importFile(page, { name: 'steam.json', buffer: Buffer.from(encodeLayout(steamBoard())) })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.locator('#world')).toHaveText('Steam special')

  // A layout that 1.1.2 exported opens as before.
  await importFile(page, fixture('built.json'))
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.locator('#world')).toHaveText('Junction and diamond')
  expect(errors).toEqual([])
})
