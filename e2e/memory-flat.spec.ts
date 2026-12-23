import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import type { Vehicle } from '../src/rail/types.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// Switching between a board packed with the American trains and an empty board must not leak
// GPU memory: renderer.info.memory geometries and textures stay flat across four switches. The
// trains are held still, so the level picker cannot change a car's detail part-way through a
// reading and leave the counters depending on how far the train had run.

const AMERICAN: Vehicle[] = [
  'northern',
  'northerntender',
  'daycoach',
  'observation',
  'widecab',
  'hopper',
  'emptyhopper',
]
/** The coal train: two detail files, the wide cab's and the hoppers', which keeps CI quick. */
const COAL: Vehicle[] = ['widecab', 'hopper', 'emptyhopper']

/** Two trains on a standard-gauge oval carry every American vehicle between them. */
function packed(): Layout {
  const layout: Layout = { ...emptyLayout('Packed American trains'), version: 2, gauge: 'standard' }
  const loop = addRailTemplate(layout, 'oval')
  placeTrain(layout, loop.spawn, { vehicles: AMERICAN.slice(0, 4) })
  placeTrain(layout, loop.spawn, { vehicles: COAL })
  return layout
}
const yard = (): Layout => ({ ...emptyLayout('Empty yard'), version: 2, gauge: 'standard' })

type Memory = { geometries: number; textures: number }

/** Put a board on the table, hold its trains still, and read the live GPU counters. */
async function onto(page: Page, layout: Layout): Promise<Memory> {
  await page.evaluate(async (next) => {
    const game = window.trestle.game as unknown as {
      replace(layout: Layout, reset?: boolean): Promise<boolean>
      paused: boolean
    }
    await game.replace(next, true)
    game.paused = true
  }, layout)
  await frames(page, 6)
  return page.evaluate(() => {
    const { renderer } = (
      window.trestle.game as unknown as {
        film: { renderer: { info: { memory: Memory } } }
      }
    ).film
    return { geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures }
  })
}

// Each board streams its stock and redraws the whole table under software rendering.
test.setTimeout(300_000)

test('geometries and textures stay flat across four switches between the packed board and an empty one', async ({
  page,
  errors,
}) => {
  // The opening board gives way to these boards' land on the first switch, and a few of its
  // textures are still on their way out for one load. Let that finish before measuring, so the
  // four switches below are the only changes the counters see.
  await onto(page, packed())
  const empty = await onto(page, yard())
  const first = await onto(page, packed())
  // The packed board really carries the American stock, so it draws more than the empty one.
  expect(first.geometries).toBeGreaterThan(empty.geometries)
  // Four switches back and forth leave both boards' counters exactly where they were.
  expect(await onto(page, yard())).toEqual(empty)
  expect(await onto(page, packed())).toEqual(first)
  expect(errors).toEqual([])
})
