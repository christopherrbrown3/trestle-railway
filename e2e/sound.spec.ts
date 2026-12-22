import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import type { Page } from '@playwright/test'
import { MeshoptDecoder } from 'meshoptimizer'
import { encodeLayout } from '../src/library/index.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The lead engine's voice on the desk (plan D5 and 4.4): the horn reads Whistle on steam,
// and the Bell pedal, on key N, shows only for an engine that carries a bell.

test.setTimeout(240_000)

// Until T13 lands the decoders, the packed expansion stock is served decoded, as in
// running-gear.spec.ts.
const io = MeshoptDecoder.ready.then(() =>
  new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder }),
)
const decoded = new Map<string, Promise<Buffer>>()
async function unpack(bytes: Buffer) {
  const reader = await io
  const document = await reader.readBinary(new Uint8Array(bytes))
  const root = document.getRoot()
  for (const extension of root.listExtensionsUsed())
    if (['EXT_meshopt_compression', 'KHR_texture_basisu'].includes(extension.extensionName))
      extension.dispose()
  for (const texture of root.listTextures()) texture.dispose()
  return Buffer.from(await reader.writeBinary(document))
}
async function servePacked(page: Page) {
  await page.route('**/stock/*.glb', async (route) => {
    const url = route.request().url()
    const response = await route.fetch()
    const bytes = await response.body()
    if (!bytes.includes('EXT_meshopt_compression')) return route.fulfill({ response })
    if (!decoded.has(url)) decoded.set(url, unpack(bytes))
    return route.fulfill({ response, body: await (decoded.get(url) as Promise<Buffer>) })
  })
}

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
  await servePacked(page)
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
  await importBoard(page, layout)
  await frames(page, 4)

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
  await page.getByLabel('Model railway').click()
  await page.keyboard.press('n')
  await expect(bell).toHaveAttribute('aria-pressed', 'true')
  await horn.click()
  await frames(page, 4)
  expect((await audio(page)).voiceNodes).toBeLessThanOrEqual(48)

  expect(errors, 'the console stayed clean').toEqual([])
})
