import type { Page } from '@playwright/test'
import type { MeshStandardMaterial, Object3D } from 'three'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The Northern on a night run in the real app (plan 5.1, T8): its smoke, steam and fire draw
// from its markers, the cab reads miles an hour and psi, and nothing reports an error.

test.setTimeout(240_000)

type Night = {
  time: number
  setView(view: 'follow' | 'cab'): void
  whistle(): void
  table: {
    fleet: { cars: { kind: string; root: Object3D; body: Object3D }[] }[]
    weather: { root: Object3D; particles: { live: number; allowed: number } }
  }
}

/** The engine's fire, dials and emitters as they stand now. */
const engine = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as Night
    const [car] = game.table.fleet[0].cars
    let fire = 0
    car.root.traverse((item) => {
      const material = (item as { material?: MeshStandardMaterial }).material
      if (material?.name === 'Firebox') fire = Math.max(fire, material.emissiveIntensity)
    })
    const { root, particles } = game.table.weather
    return {
      kind: car.kind,
      fire,
      pool: !!car.body.getObjectByName('AshpanPool'),
      needle: car.body.getObjectByName('Speedometer')?.quaternion.toArray(),
      drawn: root.children.filter((cloud) => cloud.visible).map((cloud) => cloud.name),
      particles,
    }
  })

test('the Northern runs at night with its fire, smoke and whistle, and no console errors', async ({
  page,
  errors,
}) => {
  const console: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error') console.push(message.text())
  })
  const board: Layout = { ...emptyLayout('Night steam'), version: 2, gauge: 'standard' }
  const loop = addRailTemplate(board, 'oval')
  const train = placeTrain(board, loop.spawn, {
    vehicles: ['northern', 'northerntender', 'daycoach'],
  })
  Object.assign(train, { speed: 6, throttle: 0.7, lights: true })
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'night-steam.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await frames(page, 4)
  const day = await engine(page)
  expect(day.kind).toBe('northern')
  expect(day.pool).toBe(false)

  await page.evaluate(() => {
    const game = window.trestle.game as unknown as Night
    game.time = 1.85
    game.whistle()
  })
  // The sky eases toward the hour it is set to, and the fire follows it into the dark.
  await expect.poll(async () => (await engine(page)).fire, { timeout: 60_000 }).toBeGreaterThan(2)
  const night = await engine(page)
  expect(night.fire).toBeGreaterThan(2 * day.fire)
  expect(night.pool).toBe(true)
  await expect.poll(async () => (await engine(page)).drawn, { timeout: 60_000 }).toContain('stack')
  expect(night.particles.live).toBeLessThanOrEqual(night.particles.allowed)
  expect(night.particles.allowed).toBeLessThanOrEqual(144)

  // From the engineer's seat the needle follows the speed.
  await page.evaluate(() => (window.trestle.game as unknown as Night).setView('cab'))
  await frames(page, 6)
  expect((await engine(page)).needle).not.toEqual(day.needle)
  expect(console).toEqual([])
  expect(errors).toEqual([])
})
