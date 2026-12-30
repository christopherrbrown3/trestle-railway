import type { Page } from '@playwright/test'
import { encodeLayout } from '../src/library/index.ts'
import type { Vehicle } from '../src/rail/types.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// Laurel Gap as a player meets it: its card, its trains, its cab and its tray, and trains of
// either country on both boards. The smoke tests are two, so WebKit's slow software graphics can
// share them between two shards. The log shows where their time goes.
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

/** The board with other vehicles in the first train. */
function withEngine(layout: Layout, vehicles: Vehicle[]): Layout {
  const { route: _, ...train } = layout.trains[0]
  layout.trains[0] = { ...train, vehicles }
  return { ...layout, name: 'Other engine', version: 2 }
}

async function importBoard(page: Page, layout: Layout) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'board.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(layout)),
  })
  await expect(page.locator('#world')).toHaveText(layout.name, { timeout: 180_000 })
  expect((await places(page))[0].vehicles).toEqual(layout.trains[0].vehicles)
}

/** From its card, leaving any changes to the open board behind. */
async function openLaurelGap(page: Page) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  await page.locator('[data-choice=builtin][data-id="laurelgap"]').click()
  const discard = page.getByRole('button', { name: 'Discard changes' })
  if (await discard.isVisible()) await discard.click()
  await expect(page.locator('#modal')).toBeHidden({ timeout: 240_000 })
  await expect(page.locator('#world')).toHaveText('Laurel Gap')
}

test('the Northern takes the Alpen Express round Lichtensee', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  test.setTimeout(300_000)
  await importBoard(page, withEngine(lichtensee(), ['northern', 'northerntender', 'coach']))
  await allMove(page)
  expect(errors).toEqual([])
})

test('Laurel Gap opens and runs, with its own trains and a Swiss engine', {
  tag: '@smoke',
}, async ({ page, errors }) => {
  test.setTimeout(420_000)
  const at = clock()
  await openLaurelGap(page)
  at('Laurel Gap is open')
  await allMove(page)
  at('both trains run')
  // DIAGNOSTIC (temporary): where the cab step's time goes.
  await page.evaluate(() => {
    const w = window as unknown as { trace: string[] }
    w.trace = []
    const game = window.trestle.game as unknown as {
      view: string
      film: { draw(...a: unknown[]): void; renderer: { info: any; domElement: HTMLCanvasElement } }
    }
    const canvas = document.querySelector('canvas#railway') as HTMLCanvasElement
    let last = performance.now()
    let drawn = canvas.dataset.drawn
    const tick = () => {
      const now = performance.now()
      const gap = now - last
      last = now
      const submitted = canvas.dataset.drawn !== drawn
      drawn = canvas.dataset.drawn
      if (gap > 500 || submitted) {
        const { render, programs, memory } = game.film.renderer.info
        w.trace.push(
          `t=${(now / 1000).toFixed(1)} gap=${(gap / 1000).toFixed(1)} view=${game.view} drew=${submitted} n=${drawn} calls=${render.calls} tris=${render.triangles} programs=${programs.length} textures=${memory.textures} size=${game.film.renderer.domElement.width}x${game.film.renderer.domElement.height}`,
        )
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    for (const type of ['pointerdown', 'click'])
      addEventListener(type, (e) => w.trace.push(`t=${(performance.now() / 1000).toFixed(1)} ${type} queued=${((performance.now() - e.timeStamp) / 1000).toFixed(1)}`), true)
  })
  const dump = async (step: string) => {
    at(step)
    const lines = await page.evaluate(() => (window as unknown as { trace: string[] }).trace.splice(0))
    for (const line of lines) console.log(`      ${line}`)
  }
  await dump('tracing')
  console.log(
    await page.evaluate(() => {
      const c = document.querySelector('canvas#railway') as HTMLCanvasElement
      const gl = c.getContext('webgl2') as WebGL2RenderingContext
      const d = gl.getExtension('WEBGL_debug_renderer_info')
      return `renderer=${d && gl.getParameter(d.UNMASKED_RENDERER_WEBGL)} software=${c.dataset.software}`
    }),
  )
  await frames(page, 3)
  await dump('three overview-side frames')
  await page.getByRole('button', { name: 'Camera' }).click({ timeout: 200_000 })
  await dump('Camera clicked')
  await page.getByRole('button', { name: /^Driver/ }).click({ timeout: 200_000 })
  await dump('Driver clicked')
  for (let i = 0; i < 3; i++) {
    await frames(page, 1)
    await dump(`cab frame ${i + 1}`)
  }
  expect(await page.evaluate(() => window.trestle.game.view)).toBe('cab')
  at('the cab is drawn')
  await importBoard(page, withEngine(laurelgap(), ['electric', 'daycoach', 'daycoach']))
  await allMove(page)
  at('the Swiss engine runs')
  expect(errors).toEqual([])
})

// Clicking through Build takes software WebKit six minutes, so CI does this in Chromium.
test('a player swaps the engines on both boards in Build', async ({ page, errors }) => {
  test.setTimeout(300_000)
  await relead(page, 'Alpen Express', /Northern/)
  expect((await places(page))[0].vehicles.slice(0, 3)).toEqual([
    'northern',
    'northerntender',
    'coach',
  ])
  await page.getByRole('button', { name: 'Operate', exact: true }).click()
  await allMove(page)
  await openLaurelGap(page)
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
