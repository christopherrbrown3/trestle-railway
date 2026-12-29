// Run against an unmodified production build. Hold just the optional pictures
// until after the player has used the gallery and both Build trays.
//   npm run preview -- --port 4275 --strictPort
//   node scripts/check-first-paint.mjs [webkit|chrome] [http://127.0.0.1:4275/] [slow|missing]
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium, webkit } from 'playwright'

const [engine = 'webkit', base = 'http://127.0.0.1:4275/', mode = 'slow'] = process.argv.slice(2)
assert(['webkit', 'chrome'].includes(engine))
assert(['slow', 'missing'].includes(mode))
const missing = mode === 'missing'
const origin = new URL(base).origin
const folder = `output/first-paint/${engine}-${mode}`
await mkdir(folder, { recursive: true })
const browser =
  engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 540, height: 960 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
})
const errors = []
const shots = []
const held = new Set()
const optional = /\/(?:routes\/(?:wintertal|lichtensee|laurelgap)\.jpg|scenery\.png)$/
const { promise: gate, resolve: release } = Promise.withResolvers()
page.on('pageerror', (e) => errors.push(e.message))
await page.route('**/*', async (route) => {
  const url = new URL(route.request().url())
  if (url.origin !== origin && /^https?:$/.test(url.protocol)) {
    errors.push(`Outside request ${url.origin}`)
    return route.abort()
  }
  if (optional.test(url.pathname)) {
    const name = url.pathname.split('/').pop()
    held.add(name)
    await gate
    if (missing) return route.fulfill({ status: 404, contentType: 'text/plain', body: 'Missing' })
  }
  await route.continue()
})

// Measure the displayed pixels, including any painting/compositing fault.
// The top portion of each starter card excludes the title and bottom fade.
async function capture(name, selector, count = 1) {
  const boxes = await page.locator(selector).evaluateAll((els) =>
    els.map((e) => {
      const r = e.getBoundingClientRect()
      const card = e.matches('.frame')
      const plate = e.matches('.ed-palette button')
      // Leave out the outline, selection highlight and caption of each model.
      const inset = plate ? 9 : card ? 6 : 3
      return {
        x: Math.ceil(r.x + inset),
        y: Math.ceil(r.y + inset),
        w: Math.floor(r.width - 2 * inset),
        h: Math.floor((plate ? r.height * 0.7 : card ? r.height * 0.57 : r.height) - 2 * inset),
      }
    }),
  )
  assert.equal(boxes.length, count)
  const png = await page.screenshot({ scale: 'css', path: `${folder}/${name}.png` })
  const samples = await page.evaluate(
    async ({ boxes, src }) => {
      const image = new Image()
      image.src = src
      await image.decode()
      const canvas = document.createElement('canvas')
      canvas.width = image.width
      canvas.height = image.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      ctx.drawImage(image, 0, 0)
      return boxes.map(({ x, y, w, h }) => {
        if (x < 0 || y < 0 || w < 1 || h < 1 || x + w > image.width || y + h > image.height)
          throw Error('Offscreen region')
        const pixels = ctx.getImageData(x, y, w, h).data
        let previous = 0,
          edges = 0,
          bright = 0,
          sum = 0,
          squared = 0
        for (let i = 0; i < pixels.length; i += 4) {
          const luminance = pixels[i] * 0.2126 + pixels[i + 1] * 0.7152 + pixels[i + 2] * 0.0722
          // An empty radial gradient can have high contrast, but no sharp edges.
          if ((i / 4) % w && Math.abs(luminance - previous) > 12) edges++
          previous = luminance
          sum += luminance
          squared += luminance * luminance
          if (luminance >= 140) bright++
        }
        const count = w * h
        const mean = sum / count
        return {
          mean,
          contrast: Math.sqrt(Math.max(0, squared / count - mean * mean)),
          bright: bright / count,
          edges,
        }
      })
    },
    { boxes, src: `data:image/png;base64,${png.toString('base64')}` },
  )
  shots.push({ name, boxes, samples })
  console.log(
    name,
    samples.map((s) => [Math.round(s.mean), Math.round(s.contrast), s.edges]),
  )
  return samples
}
const tap = (key) => page.locator(`[data-action="${key}"]`).tap()
const gallery = () => page.locator('#modal [data-collection=browse]').waitFor()
const cards = '#modal .gallery:first-of-type .frame'
const plates = '.ed-tray, .ed-palette:first-child > button:nth-child(-n+3)'
async function useEdgePlate(end) {
  const tray = page.locator('.ed-shelf')
  const buttons = tray.locator('.ed-palette button')
  assert.equal(await buttons.count(), 17)
  const item = end ? buttons.last() : buttons.first()
  await item.scrollIntoViewIfNeeded()
  await item.tap()
  assert.equal(await item.getAttribute('aria-pressed'), 'true')
  const [frame, plate] = await Promise.all([tray.boundingBox(), item.boundingBox()])
  assert(
    frame && plate && plate.x >= frame.x - 1 && plate.x + plate.width <= frame.x + frame.width + 1,
    'Selected plate is clipped by the scrolling shelf',
  )
}
async function closeGallery() {
  await page.keyboard.press('Escape')
  await page.locator('#modal').waitFor({ state: 'hidden' })
}
try {
  await page.goto(base, { waitUntil: 'domcontentloaded' })
  await page.waitForSelector('#railway[data-ready="true"]', { timeout: 90000 })
  await page.locator('#loading').waitFor({ state: 'hidden' })
  await tap('layouts')
  await gallery()
  const entry = await capture('gallery-entry', cards, 4)
  await page.waitForTimeout(350)
  const pending = await capture('gallery-held', cards, 4)
  await closeGallery()
  await tap('build')
  await tap('ed-tool-track')
  const track = await capture('track-entry', '.ed-tray')
  await tap('ed-shape-curve')
  assert.equal(
    await page.locator('[data-action=ed-shape-curve]').getAttribute('aria-pressed'),
    'true',
  )
  await tap('ed-tool-scenery')
  const [scenery, ...marks] = await capture('scenery-held', plates, 4)
  await tap('ed-kind-larch')
  assert.equal(await page.locator('[data-action=ed-kind-larch]').getAttribute('aria-pressed'), 'true')
  release()
  await page.waitForFunction(() =>
    performance
      .getEntriesByType('resource')
      .some((e) => new URL(e.name).pathname.endsWith('/scenery.png')),
  )
  await page.waitForTimeout(300)
  const [nextScenery, ...models] = await capture(
    `scenery-${missing ? 'fallback' : 'ready'}`,
    plates,
    4,
  )
  await useEdgePlate(true)
  const last = await capture('scenery-end', '.ed-palette:last-child button:last-child')
  // Offscreen plates must not catch touches intended for the adjacent turn keys.
  const facing = page.locator('.ed-facing .ed-note')
  await tap('ed-rot-right')
  assert.equal(await facing.textContent(), '15°')
  await tap('ed-rot-left')
  assert.equal(await facing.textContent(), '0°')
  await useEdgePlate(false)
  await tap('layouts')
  await gallery()
  if (!missing)
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('#modal .gallery:first-of-type img')]
      return images.length >= 3 && images.every((i) => i.complete && i.naturalWidth > 0)
    })
  await page.waitForTimeout(300)
  const loaded = await capture(`gallery-${missing ? 'fallback' : 'ready'}`, cards, 4)
  await page.locator('[data-choice=builtin][data-id=wintertal]').tap()
  await page.waitForFunction(
    () =>
      document.querySelector('#world')?.textContent === 'Wintertal' &&
      !document.querySelector('#modal').open,
  )
  assert.deepEqual(held, new Set(['lichtensee.jpg', 'wintertal.jpg', 'laurelgap.jpg', 'scenery.png']))
  assert.deepEqual(errors, [])
  for (const sample of [...track, scenery, nextScenery])
    assert(sample.bright > 0.005, 'Build controls painted black')
  for (const sample of [...marks, ...models, ...last])
    assert(sample.edges > 12, 'Empty scenery plate')
  for (const sample of loaded)
    assert(sample.mean > 40 && sample.contrast > 5, 'Missing final artwork')
  for (const sample of [...entry, ...pending])
    assert(sample.mean > 60 && sample.contrast > 5, 'Empty layout while photos are held')
  console.log('PASS', engine, browser.version())
} finally {
  release()
  await writeFile(
    `${folder}/report.json`,
    JSON.stringify(
      { engine, version: browser.version(), mode, base, errors, held: [...held], shots },
      null,
      2,
    ),
  )
  await browser.close()
}
