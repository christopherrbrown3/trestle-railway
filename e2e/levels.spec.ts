import type { Page } from '@playwright/test'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import type { Vehicle } from '../src/rail/types.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The Laurel Gap stock through the real decoders (plan 2.7.5) and the level picker's downloads
// (2.7.2), in the browser-test build, which carries the production Content-Security-Policy.

test.setTimeout(240_000)

const NAME = 'Every American car'
const FINE = 'Every American car at Fine'
const AMERICAN: Vehicle[] = [
  'northern',
  'northerntender',
  'daycoach',
  'observation',
  'widecab',
  'hopper',
  'emptyhopper',
]
/** The detail files those vehicles have: the empty hopper shares the hopper's model. */
const DETAIL = ['northern', 'northerntender', 'daycoach', 'observation', 'widecab', 'hopper']

/** Two trains on a standard-gauge oval carry every American vehicle between them. */
function board(name = NAME): Layout {
  const layout: Layout = { ...emptyLayout(name), version: 2, gauge: 'standard' }
  const loop = addRailTemplate(layout, 'oval')
  placeTrain(layout, loop.spawn, {
    vehicles: ['northern', 'northerntender', 'daycoach', 'observation'],
  })
  placeTrain(layout, loop.spawn, { vehicles: ['widecab', 'hopper', 'emptyhopper'] })
  return layout
}

type Watch = { console: string[]; warnings: string[]; policy: string[]; requests: string[] }
/** Console errors and warnings, policy violations and every request, from the next page load on. */
async function watch(page: Page): Promise<Watch> {
  const seen: Watch = { console: [], warnings: [], policy: [], requests: [] }
  page.on('console', (message) => {
    if (message.type() === 'error') seen.console.push(message.text())
    if (message.type() === 'warning') seen.warnings.push(message.text())
  })
  page.on('request', (request) => seen.requests.push(request.url()))
  page.on('worker', (worker) =>
    worker.on('console', (message) => {
      if (message.type() === 'error') seen.console.push(`worker: ${message.text()}`)
    }),
  )
  await page.exposeFunction('reportViolation', (text: string) => seen.policy.push(text))
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      const report = (window as unknown as { reportViolation(text: string): void }).reportViolation
      report(`${event.violatedDirective} ${event.blockedURI}`)
    })
  })
  return seen
}

type Fetched = { url: string; pictured: boolean; at: number; done?: number }
/**
 * Log every detail file the page fetches, and whether this layout had drawn a picture by then:
 * a real picture, counted by the browser-test build, while the new layout is on the table.
 */
function logDetails(page: Page, layout = NAME) {
  return page.evaluate((name) => {
    const canvas = document.querySelector<HTMLCanvasElement>('#railway') as HTMLCanvasElement
    const game = window.trestle.game as unknown as {
      layout: { name: string }
      film: { draw: (...args: unknown[]) => void }
    }
    const log = { name, pictured: false, details: [] as Fetched[] }
    Object.assign(window, { detailLog: log })
    const draw = game.film.draw.bind(game.film)
    game.film.draw = (...args) => {
      const before = canvas.dataset.drawn
      draw(...args)
      if (game.layout.name === log.name && canvas.dataset.drawn !== before) log.pictured = true
    }
    const original = window.fetch.bind(window)
    window.fetch = (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      const response = original(input, init)
      if (/-detail\.glb$/.test(url)) {
        const entry: Fetched = { url, pictured: log.pictured, at: performance.now() }
        log.details.push(entry)
        response.then(
          (reply) =>
            reply
              .clone()
              .arrayBuffer()
              .finally(() => {
                entry.done = performance.now()
              }),
          () => {
            entry.done = performance.now()
          },
        )
      }
      return response
    }
  }, layout)
}
/** Watch for the first picture of another layout from now on. */
const watchLayout = (page: Page, name: string) =>
  page.evaluate((next) => {
    const log = (window as unknown as { detailLog: { name: string; pictured: boolean } }).detailLog
    log.name = next
    log.pictured = false
  }, name)
const details = (page: Page) =>
  page.evaluate(() => (window as unknown as { detailLog: { details: Fetched[] } }).detailLog.details)

async function importBoard(page: Page, layout: Layout) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: `${layout.name}.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(layout)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 120_000 })
  await expect(page.locator('#world')).toHaveText(layout.name)
}

type Car = {
  kind: Vehicle
  level: string
  levels(): string[]
  root: { traverse(f: (o: unknown) => void): void }
}
/** Each car's kind, the level it draws, the levels it has, and whether its maps were transcoded. */
const cars = (page: Page) =>
  page.evaluate(() => {
    const game = window.trestle.game as unknown as { table: { fleet: { cars: Car[] }[] } }
    return game.table.fleet.flatMap((stock) =>
      stock.cars.map((car) => {
        let maps = 0
        let compressed = 0
        car.root.traverse((item) => {
          // Meshes only: the lamp halos are sprites with a small drawn texture of their own.
          const { isMesh, material } = item as {
            isMesh?: boolean
            material?: { map?: { isCompressedTexture?: boolean; mipmaps?: unknown[] } }
          }
          if (!isMesh || !material?.map) return
          maps++
          if (material.map.isCompressedTexture && (material.map.mipmaps?.length ?? 0) > 1)
            compressed++
        })
        return { kind: car.kind, level: car.level, levels: car.levels(), maps, compressed }
      }),
    )
  })

const setQuality = (page: Page, quality: string) =>
  page.evaluate((value) => {
    ;(window.trestle.game as unknown as { setQuality(q: string): void }).setQuality(value)
  }, quality)

const detailRequests = (seen: Watch) => seen.requests.filter((url) => /-detail\.glb/.test(url))

// One page for both settings keeps the WebKit smoke job inside its time limit on software WebGL.
test('every American vehicle loads through same-origin decoders, and only Fine fetches detail, after the first picture', {
  tag: '@smoke',
}, async ({ page, errors, probe }) => {
  const seen = await watch(page)
  await page.reload()
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  // The page runs under the production policy, which allows WebAssembly and same-origin workers.
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content')
  expect(policy).toContain("script-src 'self' 'wasm-unsafe-eval'")
  expect(policy).toContain("worker-src 'self'")
  // A layout of today's trains needs no decoders and never fetches them.
  expect(seen.requests.filter((url) => /decoders-|\/basis\//.test(url))).toEqual([])

  await logDetails(page)
  await importBoard(page, board())
  await frames(page, 8)
  const shown = await cars(page)
  expect(shown.map((car) => car.kind)).toEqual(AMERICAN)
  for (const car of shown) {
    // The base file's middle and far levels, with maps the transcoder turned into GPU textures.
    expect(car.levels, car.kind).toEqual(['middle', 'far'])
    expect(car.level, car.kind).not.toBe('full')
    expect(car.maps, car.kind).toBeGreaterThan(0)
    expect(car.compressed, car.kind).toBe(car.maps)
  }
  // Everything came from the page's own origin: the base files, the decoder script and the
  // transcoder files, and the worker that runs them. No detail file at Economy.
  const origin = new URL(probe).origin
  expect(
    seen.requests.filter((url) => !/^(data|blob):/.test(url) && !url.startsWith(origin)),
  ).toEqual([])
  for (const id of DETAIL) expect(seen.requests).toContain(`${origin}/stock/${id}.glb`)
  expect(seen.requests.some((url) => /\/assets\/decoders-[\w-]+\.js$/.test(url))).toBe(true)
  for (const file of ['basis_transcoder.wasm', 'basis_worker.js'])
    expect(seen.requests).toContain(`${origin}/basis/${file}`)
  expect(detailRequests(seen)).toEqual([])
  expect(await details(page)).toEqual([])

  // A laptop setting: clear the table of American stock, choose Fine, then open the stock again.
  // Its detail files come after the layout's first picture, one at a time.
  await importBoard(page, { ...emptyLayout('Empty yard'), version: 2, gauge: 'standard' })
  await setQuality(page, 'fine')
  await watchLayout(page, FINE)
  await importBoard(page, board(FINE))
  await expect
    .poll(async () => (await details(page)).filter((item) => item.done).length, {
      timeout: 180_000,
    })
    .toBe(DETAIL.length)
  const fetched = await details(page)
  expect(
    fetched.map((item) => new URL(item.url).pathname.replace(/^.*\/stock\//, '')).sort(),
  ).toEqual(DETAIL.map((id) => `${id}-detail.glb`).sort())
  for (const [i, item] of fetched.entries()) {
    // Each one after this layout's first picture, and each after the one before had arrived.
    expect(item.pictured, item.url).toBe(true)
    if (i > 0) expect(item.at).toBeGreaterThanOrEqual(fetched[i - 1].done ?? Number.POSITIVE_INFINITY)
  }
  // Every car grafts its full level; the driven Northern draws it from its own cab.
  await expect
    .poll(async () => (await cars(page)).every((car) => car.levels.join() === 'full,middle,far'), {
      timeout: 60_000,
    })
    .toBe(true)
  await page.evaluate(() =>
    (window.trestle.game as unknown as { setView(v: string): void }).setView('cab'),
  )
  await frames(page, 3)
  const [engine] = await cars(page)
  expect(engine.kind).toBe('northern')
  expect(engine.level).toBe('full')
  expect(seen.policy).toEqual([])
  expect(seen.console).toEqual([])
  expect(errors).toEqual([])
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('Auto draws at most middle detail and fetches no detail file', async ({ page, errors }) => {
    const seen = await watch(page)
    await page.reload()
    await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
    // The emulated device is a phone to the picker: a coarse pointer and a short screen side.
    expect(
      await page.evaluate(
        () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600,
      ),
    ).toBe(true)
    await setQuality(page, 'auto')
    await logDetails(page)
    await importBoard(page, board())
    await frames(page, 8)
    for (const car of await cars(page)) {
      expect(car.levels, car.kind).toEqual(['middle', 'far'])
      expect(car.level, car.kind).not.toBe('full')
    }
    expect(detailRequests(seen)).toEqual([])
    expect(await details(page)).toEqual([])
    expect(seen.policy).toEqual([])
    expect(seen.console).toEqual([])
    expect(errors).toEqual([])
  })
})

test('a detail file that fails leaves the middle level, a console warning and no error sheet', async ({
  page,
  errors,
}) => {
  const seen = await watch(page)
  await page.route('**/stock/observation-detail.glb', (route) => route.abort())
  await page.reload()
  await expect(page.locator('canvas[data-ready=true]')).toBeVisible({ timeout: 90_000 })
  await setQuality(page, 'fine')
  await logDetails(page)
  await importBoard(page, board())
  await expect
    .poll(async () => (await details(page)).filter((item) => item.done).length, { timeout: 180_000 })
    .toBe(DETAIL.length)
  await expect
    .poll(async () => (await cars(page)).filter((car) => car.levels.includes('full')).length, {
      timeout: 60_000,
    })
    .toBe(AMERICAN.length - 1)
  const observation = (await cars(page)).find((car) => car.kind === 'observation')
  expect(observation?.levels).toEqual(['middle', 'far'])
  expect(
    seen.warnings.some((text) => text.includes('The full level of observation is unavailable')),
  ).toBe(true)
  // The railway carries on: no error sheet, and only the refused request on the console.
  await expect(page.locator('#loading')).toBeHidden()
  await expect(page.locator('#retry')).toBeHidden()
  expect(
    seen.console.filter((text) => !/Failed to load resource|observation-detail/.test(text)),
  ).toEqual([])
  expect(errors).toEqual([])
})
