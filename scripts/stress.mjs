// Release stress test for issue #10, driven through the visible interface of any Trestle build.
// It covers the operating desk, Build, the layout library and save integrity, then a long
// session that cycles cameras and switches layouts while it samples frame rate, memory and
// live WebGL objects. The browser-test build (vite --mode e2e) also exposes the railway, so
// against that build the soak checks every train's track position, motion and lap times.
//
// Usage: node scripts/stress.mjs <chromium|chrome|webkit> <desktop|laptop|tablet|phone|tall> [options]
//   chromium  Playwright's Chromium (headless)
//   chrome    the installed Google Chrome with Metal ANGLE on macOS (headless)
//   webkit    Playwright WebKit (headless)
// Profiles: desktop 1920×1080, laptop 1680×871 at 2× (the plan's M2 size), tablet 820×1180 touch,
// phone 390×844 at 3× touch, tall 540×1096 touch.
// Options:
//   --url <address>       default https://trestle.christopherbrown.ai/
//   --phases <list>       any of load,retest,operate,build,library,save,stale,churn,run,q1
//                         (default all but run and q1)
//   --laurelgap           add Laurel Gap to the library, stale, churn and run phases
//   --layouts <list>      only these of wintertal,lichtensee,laurelgap in those phases
//   --quality <level>     auto, economy, fine or studio for the run and q1 phases, picked in
//                         Picture settings (default: the build's own, which is economy for a
//                         browser-test build and auto otherwise)
//   --minutes <n>         minutes per starting layout for the run phase (default 10)
//   --cycles <n>          layout switches in the churn phase (default 24)
//   --camera <1-5>        hold one camera through the run phase, so frame rates compare over
//                         time (default: cycle through all five)
//   --label <name>        output folder under output/stress/ (default engine-profile)
//   --headed              show the browser window instead of running headless
//
// q1 is the plan's section 5.2 comparison of Laurel Gap with Wintertal in one run: frame rate,
// draw calls and triangles at the five cameras, live WebGL objects, and a churn between the two
// for object counts and the JavaScript heap. A failed limit is a failed check.
//
// Laurel Gap opens from its gallery card once a build lists it. Until then the script imports
// src/world/laurelgap.ts from this checkout as a layout file, which only a build that shows
// unready work accepts: vite build --mode q1 for one at the player's own quality, or
// --mode e2e for the run phase. Production builds refuse it.
// Writes report.json, log.txt and captures to output/stress/<label>/ and exits non-zero when a
// check fails. Nothing leaves the browser profile, which is discarded at the end.
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, devices, webkit } from '@playwright/test'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 ? args[i + 1] : fallback
}
const [engine, profileName] = args
const profiles = {
  desktop: { viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 },
  laptop: { viewport: { width: 1680, height: 871 }, deviceScaleFactor: 2 },
  tablet: {
    viewport: { width: 820, height: 1180 },
    deviceScaleFactor: 2,
    hasTouch: true,
  },
  phone: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 3,
    hasTouch: true,
    isMobile: engine !== 'webkit' ? true : undefined,
  },
  tall: {
    viewport: { width: 540, height: 1096 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: engine !== 'webkit' ? true : undefined,
  },
}
if (!['chromium', 'chrome', 'webkit'].includes(engine) || !profiles[profileName]) {
  console.error(
    'Usage: node scripts/stress.mjs <chromium|chrome|webkit> <desktop|laptop|tablet|phone|tall> [--url U] [--phases a,b] [--minutes N] [--cycles N] [--label L] [--laurelgap] [--quality Q]',
  )
  process.exit(2)
}
// Playwright WebKit on macOS has no isMobile; touch and the size still apply.
for (const p of Object.values(profiles)) if (p.isMobile === undefined) delete p.isMobile
void devices

const url = new URL(option('url', 'https://trestle.christopherbrown.ai/')).href
const phases = option('phases', 'load,retest,operate,build,library,save,stale,churn').split(',')
const minutes = Number(option('minutes', '10'))
const cycles = Number(option('cycles', '24'))
const camera = option('camera', '')
const label = option('label', `${engine}-${profileName}`)
const headless = !args.includes('--headed')
const quality = option('quality', '')
const withLaurel = args.includes('--laurelgap') || phases.includes('q1')
/** The layouts the switching phases rotate through. */
const only = option('layouts', '')
const tables = [
  ['wintertal', 'Wintertal'],
  ['lichtensee', 'Lichtensee'],
  ...(withLaurel ? [['laurelgap', 'Laurel Gap']] : []),
].filter(([id]) => !only || only.split(',').includes(id))
/** Laurel Gap as an exported layout file, for a build whose gallery does not list it yet. */
async function laurelFile() {
  const { laurelgap } = await import('../src/world/laurelgap.ts')
  const { encodeLayout } = await import('../src/library/layout.ts')
  return {
    name: 'laurel-gap.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(laurelgap())),
  }
}
const laurel = withLaurel ? await laurelFile() : undefined
const out = join(root, 'output', 'stress', label)
mkdirSync(out, { recursive: true })

const log = []
const report = {
  engine,
  profile: profileName,
  url,
  headless,
  phases,
  quality: option('quality', 'default'),
  checks: [],
  samples: [],
  laps: {},
}
let failures = 0
const note = (line) => {
  const stamped = `${new Date().toISOString().slice(11, 19)} ${line}`
  log.push(stamped)
  console.log(stamped)
}
const ok = (cond, msg, detail) => {
  report.checks.push({ phase: report.phase, pass: Boolean(cond), msg, detail })
  note(
    `${cond ? 'PASS' : 'FAIL'} [${report.phase}] ${msg}${detail ? ` (${JSON.stringify(detail)})` : ''}`,
  )
  if (!cond) failures++
  return Boolean(cond)
}
const save = () => {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 2))
  writeFileSync(join(out, 'log.txt'), `${log.join('\n')}\n`)
}
const after = (ms) => new Promise((r) => setTimeout(r, ms))

/** Count live WebGL objects by wrapping the context's create and delete calls. */
function instrument() {
  const live = {}
  const pairs = {
    Buffer: 'buffers',
    Texture: 'textures',
    Program: 'programs',
    Shader: 'shaders',
    Framebuffer: 'framebuffers',
    Renderbuffer: 'renderbuffers',
    VertexArray: 'vertexArrays',
    Query: 'queries',
  }
  // Running totals of draw calls and triangles, counted as three's renderer.info counts them.
  const draws = { calls: 0, triangles: 0 }
  const state = { live, draws, contexts: 0, lost: 0, restored: 0, renderer: '' }
  const gl2 = window.WebGL2RenderingContext?.prototype
  const count = (mode, n, instances) => {
    draws.calls++
    // 4 is TRIANGLES, 5 a strip and 6 a fan.
    if (mode === 4) draws.triangles += (n / 3) * instances
    else if (mode === 5 || mode === 6) draws.triangles += (n - 2) * instances
  }
  for (const [name, read] of gl2
    ? [
        ['drawArrays', (a) => [a[0], a[2], 1]],
        ['drawElements', (a) => [a[0], a[1], 1]],
        ['drawArraysInstanced', (a) => [a[0], a[2], a[3]]],
        ['drawElementsInstanced', (a) => [a[0], a[1], a[4]]],
        ['drawRangeElements', (a) => [a[0], a[3], 1]],
      ]
    : []) {
    const draw = gl2[name]
    gl2[name] = function (...a) {
      count(...read(a))
      return draw.apply(this, a)
    }
  }
  for (const proto of [window.WebGL2RenderingContext?.prototype].filter(Boolean)) {
    for (const [kind, key] of Object.entries(pairs)) {
      live[key] = 0
      const make = proto[`create${kind}`]
      const drop = proto[`delete${kind}`]
      if (!make || !drop) continue
      proto[`create${kind}`] = function (...a) {
        const made = make.apply(this, a)
        if (made) live[key]++
        return made
      }
      proto[`delete${kind}`] = function (obj, ...a) {
        if (obj && !obj.__gone) {
          live[key]--
          try {
            obj.__gone = true
          } catch {}
        }
        return drop.call(this, obj, ...a)
      }
    }
  }
  const get = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext = function (kind, ...a) {
    const ctx = get.call(this, kind, ...a)
    if (ctx && /webgl/.test(kind) && !this.__watched) {
      this.__watched = true
      state.contexts++
      this.addEventListener('webglcontextlost', () => state.lost++)
      this.addEventListener('webglcontextrestored', () => state.restored++)
      try {
        const debug = ctx.getExtension('WEBGL_debug_renderer_info')
        state.renderer = String(
          ctx.getParameter(debug ? debug.UNMASKED_RENDERER_WEBGL : ctx.RENDERER),
        )
      } catch {}
    }
    return ctx
  }
  window.__stress = state
}

function launch() {
  if (engine === 'webkit') return webkit.launch({ headless })
  // Headless Chromium falls back to SwiftShader, which cannot draw this scene at 1080p.
  if (engine === 'chromium')
    return chromium.launch({
      headless,
      args: ['--enable-precise-memory-info', '--ignore-gpu-blocklist', '--use-angle=metal'],
    })
  const flags = ['--ignore-gpu-blocklist', '--enable-precise-memory-info']
  if (process.platform === 'darwin') flags.push('--use-angle=metal')
  return chromium.launch({ channel: 'chrome', headless, args: flags })
}

const browser = await launch()
report.browserVersion = `${engine === 'webkit' ? 'WebKit' : engine === 'chrome' ? 'Chrome' : 'Chromium'} ${browser.version()}`
const context = await browser.newContext({
  ...profiles[profileName],
  // Keep the measured session free of reduced-motion shortcuts.
  reducedMotion: 'no-preference',
  acceptDownloads: true,
})
await context.addInitScript(instrument)
const page = await context.newPage()
const errors = []
const origins = new Set()
page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(`console: ${m.text()}`)
})
page.on('request', (r) => {
  const u = r.url()
  if (/^https?:/.test(u)) origins.add(new URL(u).origin)
})
const cdp = engine === 'webkit' ? undefined : await context.newCDPSession(page)
if (cdp) await cdp.send('Performance.enable')

const touch = Boolean(profiles[profileName].hasTouch)
const shot = async (name, opts = {}) => {
  const file = join(out, `${name}.png`)
  await page.screenshot({ path: file, ...opts })
  return file
}
const tap = async (locator) => {
  if (touch) await locator.tap()
  else await locator.click()
}
const modal = page.locator('#modal[open]')
const probeBuild = async () => page.evaluate(() => Boolean(window.trestle))

/** Frame intervals from requestAnimationFrame, plus heap and live WebGL objects. */
async function sample(tag, { collect = false } = {}) {
  const frames = await page.evaluate(async () => {
    const tick = () => new Promise(requestAnimationFrame)
    for (let i = 0; i < 10; i++) await tick()
    const gaps = []
    let prev = await tick()
    for (let i = 0; i < 90; i++) {
      const now = await tick()
      gaps.push(now - prev)
      prev = now
    }
    gaps.sort((a, b) => a - b)
    const mean = gaps.reduce((s, n) => s + n, 0) / gaps.length
    return {
      fps: Number((1000 / mean).toFixed(1)),
      medianFps: Number((1000 / gaps[Math.floor(gaps.length / 2)]).toFixed(1)),
      p95Ms: Number(gaps[Math.floor(gaps.length * 0.95)].toFixed(1)),
      worstMs: Number(gaps.at(-1).toFixed(1)),
    }
  })
  const gl = await page.evaluate(() => ({ ...window.__stress.live, lost: window.__stress.lost }))
  let heapMB
  if (cdp) {
    // Without this a heap reading says as much about the collector's timing as about the game.
    if (collect) await cdp.send('HeapProfiler.collectGarbage')
    const { metrics } = await cdp.send('Performance.getMetrics')
    const used = metrics.find((m) => m.name === 'JSHeapUsedSize')?.value
    heapMB = used ? Number((used / 2 ** 20).toFixed(1)) : undefined
  }
  let rssMB
  if (engine === 'webkit') {
    // Playwright's WebKit runs its web content in processes under its own cache folder.
    try {
      const ps = execFileSync('ps', ['-axo', 'rss=,command='], { encoding: 'utf8' })
      const kb = ps
        .split('\n')
        .filter((l) => /ms-playwright\/webkit/.test(l))
        .reduce((s, l) => s + Number(l.trim().split(/\s+/)[0] || 0), 0)
      rssMB = Number((kb / 1024).toFixed(0))
    } catch {}
  }
  const s = { t: Math.round((Date.now() - started) / 1000), tag, ...frames, heapMB, rssMB, gl }
  report.samples.push(s)
  note(
    `sample ${tag}: ${frames.fps} fps p95 ${frames.p95Ms} ms${heapMB ? `, heap ${heapMB} MB` : ''}${rssMB ? `, RSS ${rssMB} MB` : ''}, textures ${gl.textures}, buffers ${gl.buffers}, programs ${gl.programs}, lost ${gl.lost}`,
  )
  return s
}

const ready = async () => {
  await page.locator('canvas#railway[data-ready=true]').waitFor({ timeout: 120000 })
  await page.locator('#loading').waitFor({ state: 'hidden', timeout: 60000 })
}
const lostText = () =>
  page.evaluate(() =>
    /lost its graphics connection|Reconnecting/i.test(
      document.querySelector('#loading')?.textContent ?? '',
    ) && !document.querySelector('#loading')?.hidden
      ? document.querySelector('#loading p')?.textContent
      : '',
  )

/** Open a layout card in the library and wait for the railway to come back. */
async function openCard(selector, name) {
  await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
  await modal.waitFor()
  await tap(page.locator(selector).first())
  // Unsaved changes ask first; discard them so the switch goes ahead.
  const discard = page.locator('[data-collection=guard] [data-choice=discard]')
  await discard.waitFor({ timeout: 1200 }).then(
    () => tap(discard),
    () => {},
  )
  await modal.waitFor({ state: 'hidden', timeout: 90000 })
  if (name) await page.locator('#world').filter({ hasText: name }).waitFor({ timeout: 30000 })
  // A blank board or a saved layout without trains opens in Build; return to the desk.
  const run = page.getByRole('button', { name: 'Run trains' })
  if (await run.isVisible().catch(() => false)) await tap(run)
}

/** Open Laurel Gap from its card, or import it where the gallery does not list it yet. */
async function openLaurelGap() {
  await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
  await modal.waitFor()
  const card = page.locator('[data-choice=builtin][data-id="laurelgap"]')
  const listed = await card.count()
  if (listed) await tap(card)
  else await page.locator('body > input[type=file]').setInputFiles(laurel)
  const discard = page.locator('[data-collection=guard] [data-choice=discard]')
  await discard.waitFor({ timeout: 2500 }).then(
    () => tap(discard),
    () => {},
  )
  await page.locator('#world').filter({ hasText: 'Laurel Gap' }).waitFor({ timeout: 90000 })
  await modal.waitFor({ state: 'hidden', timeout: 90000 })
  const run = page.getByRole('button', { name: 'Run trains' })
  if (await run.isVisible().catch(() => false)) await tap(run)
}
const openLayout = (id, name) =>
  id === 'laurelgap' ? openLaurelGap() : openCard(`[data-choice=builtin][data-id="${id}"]`, name)

/** Choose a graphics quality in Picture settings, as a player does. */
async function setQuality(level) {
  await tap(page.getByRole('button', { name: 'Menu', exact: true }))
  await tap(page.locator('#popover [data-action=settings]'))
  await tap(page.locator(`[data-action=level-${level}]`))
  await tap(page.locator('[data-action=close]').last())
  await page.locator(`[data-action=level-${level}]`).waitFor({ state: 'hidden' })
}

/** Put a train on the controller, by its place in the layout's list. */
async function drive(index) {
  await tap(page.locator('[data-action=dispatch]'))
  await tap(page.locator(`#popover [data-action="train-${index}"]`))
}

/** Wait until detail files have loaded: live objects unchanged for five seconds in a row. */
async function settle() {
  const read = () => page.evaluate(() => JSON.stringify(window.__stress.live))
  let last = await read()
  let same = 0
  for (let i = 0; i < 90 && same < 5; i++) {
    await after(1000)
    const now = await read()
    same = now === last ? same + 1 : 0
    last = now
  }
  return JSON.parse(last)
}

/** The median draw calls and triangles of fifteen pictures, shadow and lens passes included. */
const drawCost = () =>
  page.evaluate(async () => {
    const tick = () => new Promise(requestAnimationFrame)
    await tick()
    const { draws } = window.__stress
    let { calls, triangles } = draws
    const c = []
    const t = []
    for (let i = 0; i < 15; i++) {
      await tick()
      c.push(draws.calls - calls)
      t.push(draws.triangles - triangles)
      ;({ calls, triangles } = draws)
    }
    const mid = (list) => list.sort((a, b) => a - b)[7]
    const canvas = document.querySelector('#railway')
    return { calls: mid(c), triangles: Math.round(mid(t)), pixels: [canvas.width, canvas.height] }
  })

/** Decode a PNG in a scratch page and return its mean luminance and dark share. */
async function brightness(buffer) {
  const scratch = await context.newPage()
  try {
    return await scratch.evaluate(async (b64) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const c = document.createElement('canvas')
      c.width = img.width
      c.height = img.height
      const g = c.getContext('2d')
      g.drawImage(img, 0, 0)
      const d = g.getImageData(0, 0, c.width, c.height).data
      let sum = 0
      let dark = 0
      for (let i = 0; i < d.length; i += 4) {
        const y = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]
        sum += y
        if (y < 14) dark++
      }
      const n = d.length / 4
      return { mean: Number((sum / n).toFixed(1)), dark: Number((dark / n).toFixed(3)) }
    }, buffer.toString('base64'))
  } finally {
    await scratch.close()
  }
}

/** Shrink a screenshot to 48×27 RGB for comparing whole pictures. */
async function thumb(buffer, type = 'png') {
  const scratch = await context.newPage()
  try {
    return await scratch.evaluate(
      async ([b64, mime]) => {
        const img = new Image()
        img.src = `data:image/${mime};base64,${b64}`
        await img.decode()
        const c = document.createElement('canvas')
        c.width = 48
        c.height = 27
        const g = c.getContext('2d')
        g.drawImage(img, 0, 0, 48, 27)
        return [...g.getImageData(0, 0, 48, 27).data].filter((_, i) => i % 4 !== 3)
      },
      [buffer.toString('base64'), type],
    )
  } finally {
    await scratch.close()
  }
}
const distance = (a, b) => a.reduce((s, v, i) => s + Math.abs(v - b[i]), 0) / a.length

/** The open dialog's paint: background alpha, opacity, text colours and their contrast. */
const looks = () =>
  page.evaluate(() => {
    const d = document.querySelector('#modal')
    const parse = (c) => (c.match(/[\d.]+/g) ?? []).map(Number)
    const lum = ([r, g, b]) => {
      const f = (v) => {
        const s = v / 255
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
    }
    const bg = parse(getComputedStyle(d).backgroundColor)
    const texts = [...d.querySelectorAll('h2, p, dt, dd, legend, label, .field span, strong')]
      .filter((e) => e.getClientRects().length && e.textContent.trim())
      .map((e) => parse(getComputedStyle(e).color))
    const ratio = (fg) => {
      const [a, b] = [lum(fg), lum(bg)].sort((x, y) => y - x)
      return (a + 0.05) / (b + 0.05)
    }
    const ratios = texts.map(ratio)
    const r = d.getBoundingClientRect()
    return {
      background: getComputedStyle(d).backgroundColor,
      alpha: bg[3] ?? 1,
      opacity: Number(getComputedStyle(d).opacity),
      minContrast: ratios.length ? Number(Math.min(...ratios).toFixed(2)) : undefined,
      fits: r.left >= -1 && r.right <= innerWidth + 1 && r.top >= -1,
      clipped: d.scrollWidth > d.clientWidth + 1,
    }
  })

const started = Date.now()
try {
  // ---------------------------------------------------------------- load
  report.phase = 'load'
  const t0 = Date.now()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await ready()
  report.loadMs = Date.now() - t0
  report.renderer = await page.evaluate(() => window.__stress.renderer)
  report.probe = await probeBuild()
  note(`${report.browserVersion} · ${report.renderer} · probe build ${report.probe}`)
  ok(report.loadMs < 15000, `railway ready in ${report.loadMs} ms`)
  await after(1500)
  await shot('01-loaded')
  await sample('loaded')

  // ---------------------------------------------------------------- retests
  if (phases.includes('retest')) {
    report.phase = 'retest'
    // #41: the gallery on its first paint, before any thumbnail could have been cached.
    await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
    await modal.waitFor()
    const cards = page.locator('[data-choice=builtin]')
    await cards.first().waitFor()
    const first = []
    for (let i = 0; i < (await cards.count()); i++)
      first.push(await brightness(await cards.nth(i).screenshot({ animations: 'allow' })))
    await shot('41-gallery-first-paint')
    await after(1500)
    const later = []
    for (let i = 0; i < (await cards.count()); i++)
      later.push(await brightness(await cards.nth(i).screenshot()))
    await shot('41-gallery-settled')
    ok(
      first.every((b) => b.mean > 30 && b.dark < 0.5),
      '#41 gallery thumbnails are not black on first paint',
      { first, later },
    )
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })

    // #57: Controls help from the menu.
    await tap(page.getByRole('button', { name: 'Menu', exact: true }))
    await tap(page.locator('#popover [data-action=help]'))
    await modal.waitFor()
    // Dialogs rise over 0.18 s; judge the settled panel, and keep the first frame as a picture.
    await shot('57-controls-help-first-frame')
    await after(300)
    const help = await looks()
    await shot('57-controls-help')
    ok(
      help.alpha >= 0.95 && help.opacity === 1 && help.minContrast >= 4.5 && help.fits,
      '#57 Controls help is opaque, readable and on screen',
      help,
    )
    await page.keyboard.press('Escape')
    await modal.waitFor({ state: 'hidden' })

    // #42: New train dialog in Build.
    await tap(page.getByRole('button', { name: 'Build', exact: true }))
    await page.getByRole('toolbar', { name: 'Build tools' }).waitFor()
    await tap(page.getByRole('button', { name: /^Trains/ }))
    await tap(page.getByRole('button', { name: 'Choose the next train' }))
    await modal.getByRole('heading', { name: 'New train' }).waitFor()
    await shot('42-new-train-first-frame')
    await after(300)
    const fresh = await looks()
    await shot('42-new-train')
    ok(
      fresh.alpha >= 0.95 &&
        fresh.opacity === 1 &&
        fresh.minContrast >= 4.5 &&
        fresh.fits &&
        !fresh.clipped,
      '#42 New train dialog is opaque, readable and fits',
      fresh,
    )
    await tap(modal.getByRole('button', { name: 'Cancel' }))
    await modal.waitFor({ state: 'hidden' })
    await tap(page.getByRole('button', { name: 'Run trains' }))
    await page.getByRole('toolbar', { name: 'Build tools' }).waitFor({ state: 'hidden' })

    // #61: rapid camera switching, by key and by menu.
    const before = await page.evaluate(() => window.__stress.lost)
    for (let round = 0; round < 12; round++) {
      for (const key of ['1', '2', '3', '4', '5', 'c', 'c', 'c']) {
        await page.keyboard.press(key)
        await after(touch ? 120 : 60)
      }
    }
    for (let i = 0; i < 5; i++) {
      await tap(page.getByRole('button', { name: 'Camera', exact: true }))
      await tap(page.locator(`#popover [data-action="view-${i}"]`))
      await after(400)
    }
    await after(2500)
    const lost = (await page.evaluate(() => window.__stress.lost)) - before
    const text = await lostText()
    await shot('61-after-camera-switching')
    ok(!lost && !text, '#61 101 camera switches keep the graphics context', { lost, text })
    await page.keyboard.press('1')
  }

  // ---------------------------------------------------------------- operate
  if (phases.includes('operate')) {
    report.phase = 'operate'
    const pause = page.getByRole('button', { name: 'Pause', exact: true })
    const speed = async () => Number(await page.locator('#speed').textContent())
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 0, null, {
      timeout: 30000,
    })
    ok((await speed()) > 0, 'the starting train runs')
    await tap(pause)
    ok(await page.locator('#desk.paused').isVisible(), 'Pause halts the desk')
    await tap(page.getByRole('button', { name: 'Resume', exact: true }))
    const throttle = page.getByRole('slider', { name: /throttle/i })
    const idle = Number(await throttle.inputValue())
    await throttle.focus()
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowUp')
    ok(
      Number(await throttle.inputValue()) === Math.min(100, idle + 5),
      'arrow keys move the throttle',
    )
    await page
      .locator('#railway')
      .focus()
      .catch(() => {})
    const brake = page.getByRole('button', { name: 'Brake', exact: true })
    await tap(brake)
    ok((await brake.getAttribute('aria-pressed')) === 'true', 'Brake applies')
    await page.waitForFunction(
      () => Number(document.querySelector('#speed').textContent) === 0,
      null,
      {
        timeout: 60000,
      },
    )
    ok(true, 'the brake stops the train')
    await tap(page.getByRole('button', { name: 'Reverse', exact: true }))
    ok(
      (await page
        .getByRole('button', { name: 'Reverse', exact: true })
        .getAttribute('aria-pressed')) === 'true',
      'Reverse selects',
    )
    await tap(page.getByRole('button', { name: 'Forward', exact: true }))
    await throttle.fill(String(idle || 60))
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 5, null, {
      timeout: 60000,
    })
    ok(true, 'reopening the throttle drives again')
    const sound = page.getByRole('button', { name: 'Sound', exact: true })
    await tap(page.getByRole('button', { name: 'Horn', exact: true }))
    // Starting the audio device is asynchronous, so allow it a moment.
    const sounding = await page
      .waitForFunction(
        () => document.querySelector('[data-action=sound]')?.getAttribute('aria-pressed') === 'true',
        null,
        { timeout: 5000 },
      )
      .then(
        () => true,
        () => false,
      )
    ok(
      sounding,
      'the horn turns sound on',
      sounding ? undefined : { notice: await page.locator('#notice').textContent() },
    )
    await tap(sound)
    ok((await sound.getAttribute('aria-pressed')) === 'false', 'Sound turns off')
    await tap(page.getByRole('button', { name: 'Time of day', exact: true }))
    await tap(page.locator('#popover [data-action="hour-2"]'))
    await after(1200)
    await shot('operate-night')
    await tap(page.getByRole('button', { name: 'Time of day', exact: true }))
    await tap(page.locator('#popover [data-action="hour-0"]'))
    const names = []
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press(String(i + 1))
      await after(900)
      names.push(
        (await page.getByRole('button', { name: 'Camera', exact: true }).textContent()).trim(),
      )
      await shot(`operate-camera-${i + 1}`)
    }
    ok(new Set(names).size === 5, 'keys 1–5 select five different cameras', names)
    await page.keyboard.press('c')
    await after(400)
    ok(
      (await page.getByRole('button', { name: 'Camera', exact: true }).textContent()).trim() ===
        names[0],
      'C cycles from the last camera to the first',
    )
    await tap(page.locator('[data-action=dispatch]'))
    const point = page.locator('#popover [data-point]:not(:disabled)').first()
    if (await point.count()) {
      const was = await point.locator('small').textContent()
      await tap(point)
      await after(300)
      const now = await page.locator('#popover [data-point]').first().locator('small').textContent()
      ok(was !== now, 'a free switch changes route', { was, now })
    } else ok(false, 'a free switch is listed')
    await page.keyboard.press('Escape')
    // Narrow screens keep Hide controls in the menu rather than the top bar.
    const hide = page.locator('header [data-action=hide]')
    if (await hide.isVisible()) await tap(hide)
    else {
      await tap(page.getByRole('button', { name: 'Menu', exact: true }))
      await tap(page.locator('#popover [data-action=hide]'))
    }
    await after(400)
    ok(await page.getByRole('button', { name: 'Layouts', exact: true }).isHidden(), 'controls hide')
    await page.keyboard.press('h')
    await page.keyboard.press('1')
  }

  // ---------------------------------------------------------------- build
  if (phases.includes('build')) {
    report.phase = 'build'
    await openCard('[data-choice=blank]', '')
    // openCard returns to Run; go back to Build for the blank board.
    await tap(page.getByRole('button', { name: 'Build', exact: true }))
    await page.locator('[data-action=ed-preset-passing]').waitFor()
    await tap(page.locator('[data-action=ed-preset-passing]'))
    await after(1500)
    await tap(page.getByRole('button', { name: /^Scenery/ }))
    await tap(page.locator('[data-action=ed-kind-pine]'))
    const box = await page.locator('#railway').boundingBox()
    const spot = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.3 }
    if (touch) await page.touchscreen.tap(spot.x, spot.y)
    else await page.mouse.click(spot.x, spot.y)
    await after(800)
    const undo = page.getByRole('button', { name: 'Undo' })
    ok(await undo.isEnabled(), 'placing scenery can be undone')
    await tap(page.getByRole('button', { name: /^Trains/ }))
    ok(
      await page.getByRole('group', { name: 'Trains on this layout' }).isVisible(),
      'the circuit preset brings a train',
    )
    await shot('build-circuit')
    await tap(page.getByRole('button', { name: 'Run trains' }))
    // A placed train waits with its throttle closed.
    await page.getByRole('slider', { name: /throttle/i }).fill('60')
    await page.waitForFunction(() => Number(document.querySelector('#speed').textContent) > 0, null, {
      timeout: 60000,
    })
    ok(true, 'the new circuit runs its train')
  }

  // ---------------------------------------------------------------- library and save
  if (phases.includes('library') || phases.includes('save')) {
    report.phase = 'library'
    for (const [id, name] of tables) {
      await openLayout(id, name)
      await page.waitForFunction(
        () => Number(document.querySelector('#speed').textContent) > 0,
        null,
        {
          timeout: 60000,
        },
      )
      ok(true, `${name} opens and its train runs`)
      await shot(`library-${id}`)
    }
    if (phases.includes('save')) {
      report.phase = 'save'
      const name = `Stress ${engine} ${profileName}`
      // Change something visible first: night, and the first switch.
      await tap(page.locator('[data-action=dispatch]'))
      const point = page.locator('#popover [data-point]:not(:disabled)').first()
      if (await point.count()) await tap(point)
      await page.keyboard.press('Escape')
      await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
      await tap(modal.locator('[data-choice=save]'))
      await modal.locator('input[name=name]').fill(name)
      await tap(modal.locator('button[type=submit]'))
      await modal.waitFor({ state: 'hidden', timeout: 30000 })
      const stored = () =>
        page.evaluate(() =>
          Object.fromEntries(
            Object.keys(localStorage)
              .filter((k) => k.startsWith('trestle.layout.'))
              .map((k) => [k, localStorage.getItem(k)]),
          ),
        )
      const saved = await stored()
      const key = Object.keys(saved).find((k) => saved[k].includes(name))
      ok(Boolean(key), 'the layout is stored under its name', { keys: Object.keys(saved).length })
      await page.reload()
      await ready()
      const reloaded = await stored()
      ok(
        key && reloaded[key] === saved[key],
        'reload leaves the stored layout byte-for-byte unchanged',
      )
      await openCard(`[data-choice=open]:has-text("${name}")`, name)
      ok(
        await page.locator('#world').filter({ hasText: name }).isVisible(),
        'the saved layout reopens after reload',
      )
      await page.waitForFunction(
        () => Number(document.querySelector('#speed').textContent) > 0,
        null,
        {
          timeout: 60000,
        },
      )
      ok(true, 'its train runs after reload')
      await openCard('[data-choice=builtin][data-id="wintertal"]', 'Wintertal')
      await openCard(`[data-choice=open]:has-text("${name}")`, name)
      const back = await stored()
      ok(back[key] === saved[key], 'switching away and back leaves the save unchanged')
      await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
      const card = modal.locator('.layout-card', { hasText: name })
      const thumb = await brightness(await card.locator('.frame').screenshot())
      ok(thumb.mean > 25, 'the saved card shows a picture', thumb)
      await shot('save-library')
      await page.keyboard.press('Escape')
    }
  }

  // ---------------------------------------------------------------- stale
  // After a layout switch, does any frame still show the previous layout once the dialog
  // has gone? Each switch compares a burst of captures with the settled old and new tables.
  if (phases.includes('stale')) {
    report.phase = 'stale'
    await openCard('[data-choice=builtin][data-id="lichtensee"]', 'Lichtensee')
    // Hide the controls so only the railway is compared.
    await page.keyboard.press('h')
    await after(2500)
    const switches = Math.max(4, Math.min(cycles, 8))
    const stale = []
    for (let i = 0; i < switches; i++) {
      const [id, name] = tables[i % tables.length]
      const before = await thumb(await page.screenshot({ type: 'jpeg', quality: 60 }), 'jpeg')
      await page.keyboard.press('h')
      await tap(page.getByRole('button', { name: 'Layouts', exact: true }))
      await modal.waitFor()
      // Chromium streams every painted frame; WebKit falls back to back-to-back captures.
      const cast = []
      const onFrame = (f) => {
        cast.push({ at: Date.now(), shot: Buffer.from(f.data, 'base64') })
        cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {})
      }
      if (cdp) {
        cdp.on('Page.screencastFrame', onFrame)
        await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 60, everyNthFrame: 1 })
      }
      const card = page.locator(`[data-choice=builtin][data-id="${id}"]`)
      // An imported layout has no card; its file goes to the dialog that is already open.
      if (id === 'laurelgap' && !(await card.count()))
        await page.locator('body > input[type=file]').setInputFiles(laurel)
      else await tap(card)
      const burst = []
      const t0 = Date.now()
      let closedAt = 0
      while (Date.now() - t0 < 30000) {
        const open = await page.evaluate(() => document.querySelector('#modal').open)
        if (!open && !closedAt) closedAt = Date.now()
        if (closedAt) {
          if (!cdp)
            burst.push({
              ms: Date.now() - closedAt,
              shot: await page.screenshot({ type: 'jpeg', quality: 60 }),
            })
          else await after(50)
          if (Date.now() - closedAt > 1500) break
        } else await after(10)
      }
      if (cdp) {
        await cdp.send('Page.stopScreencast')
        cdp.off('Page.screencastFrame', onFrame)
        // Keep frames from just before the close was seen, since polling lags the paint.
        for (const f of cast)
          if (f.at >= closedAt - 120) burst.push({ ms: f.at - closedAt, shot: f.shot })
      }
      await page.locator('#world').filter({ hasText: name }).waitFor()
      await page.keyboard.press('h')
      await after(2500)
      const settled = await thumb(await page.screenshot({ type: 'jpeg', quality: 60 }), 'jpeg')
      const apart = distance(before, settled)
      const frames = []
      for (const [n, f] of burst.entries()) {
        const t = await thumb(f.shot, 'jpeg')
        const old = distance(t, before)
        const fresh = distance(t, settled)
        frames.push({ ms: f.ms, old: Number(old.toFixed(1)), fresh: Number(fresh.toFixed(1)) })
        if (f.ms <= 200 || old < fresh)
          writeFileSync(join(out, `stale-${i + 1}-${id}-${n}-${f.ms}ms.jpg`), f.shot)
      }
      // Polling sees the close up to a frame late; judge frames a frame or more after it.
      // Screencast frames are stamped on arrival, so the last picture with the dialog open can
      // arrive just after the close. A repeat of that picture is not a stale railway frame.
      const lastOpen = frames.filter((f) => f.ms < 20).at(-1)
      const repeat = (f) => lastOpen && f.old === lastOpen.old && f.fresh === lastOpen.fresh
      const suspect = frames.filter((f) => f.ms >= 20 && f.old < f.fresh * 0.8 && !repeat(f))
      if (suspect.length) stale.push({ switch: i + 1, to: id, suspect })
      report.samples.push({ tag: `stale-${i + 1}-${id}`, apart: Number(apart.toFixed(1)), frames })
      note(
        `switch ${i + 1} to ${name}: ${frames.length} ${cdp ? 'screencast' : 'captured'} frames in the first 1.5 s after the dialog closed, old/new picture distance ${apart.toFixed(1)}, first frame after closing old ${frames.find((f) => f.ms >= 20)?.old} new ${frames.find((f) => f.ms >= 20)?.fresh}`,
      )
    }
    await page.keyboard.press('h')
    ok(
      !stale.length,
      'no frame of the previous layout shows after a layout switch',
      stale.length ? stale : undefined,
    )
  }

  // ---------------------------------------------------------------- churn
  if (phases.includes('churn')) {
    report.phase = 'churn'
    // The first visit to each layout and camera builds lasting resources (the cab, the
    // trackside and close-up rigs), so measure growth from a warmed-up table.
    for (const [id, name] of [...tables, ...tables]) {
      await openLayout(id, name)
      for (const key of ['2', '3', '4', '5', '1']) {
        await page.keyboard.press(key)
        await after(500)
      }
    }
    await after(4000)
    const base = await sample('churn-start', { collect: true })
    for (let i = 0; i < cycles; i++) {
      const [id, name] = tables[i % tables.length]
      await openLayout(id, name)
      for (const key of ['2', '3', '4', '5', '1']) {
        await page.keyboard.press(key)
        await after(500)
      }
      if (i % 4 === 3) await sample(`churn-${i + 1}-${id}`)
      const text = await lostText()
      if (text) {
        ok(false, `graphics context lost after ${i + 1} switches`, { text })
        await shot(`churn-lost-${i + 1}`)
        break
      }
    }
    // Compare like with like: finish on the layout the warm-up finished on.
    await openLayout(...tables.at(-1))
    await after(4000)
    const end = await sample('churn-end', { collect: true })
    const grew = Object.fromEntries(Object.keys(base.gl).map((k) => [k, end.gl[k] - base.gl[k]]))
    ok(
      Math.abs(grew.textures) <= 8 && Math.abs(grew.buffers) <= 40 && Math.abs(grew.programs) <= 6,
      `live WebGL objects return to the start after ${cycles} layout switches`,
      grew,
    )
    if (base.heapMB && end.heapMB)
      ok(end.heapMB < base.heapMB * 1.5 + 20, 'JS heap stays bounded', {
        from: base.heapMB,
        to: end.heapMB,
      })
    await shot('churn-end')
  }

  // ---------------------------------------------------------------- run
  if (phases.includes('run')) {
    report.phase = 'run'
    const probe = await probeBuild()
    if (quality) await setQuality(quality)
    // Each starting layout runs once. Laurel Gap runs once behind each of its two trains.
    const runs = tables.flatMap(([id, name]) =>
      id === 'laurelgap'
        ? [
            [id, name, 0, 'laurelgap-passenger'],
            [id, name, 1, 'laurelgap-coal'],
          ]
        : [[id, name, undefined, id]],
    )
    for (const [id, name, train, key] of runs) {
      await openLayout(id, name)
      if (train !== undefined) await drive(train)
      const t0 = Date.now()
      const stills = new Map()
      let stalled = false
      let standing = 0
      const laps = []
      const views = camera ? [camera] : ['1', '2', '3', '4', '5']
      let n = 0
      while (Date.now() - t0 < minutes * 60000) {
        await page.keyboard.press(views[n++ % views.length])
        await after(15000)
        const kmh = Number(await page.locator('#speed').textContent())
        const text = await lostText()
        if (text) {
          ok(false, `${key}: graphics lost during the run`, { text })
          break
        }
        if (probe) {
          const state = await page.evaluate(() => {
            const g = window.trestle.game
            const ids = new Set(g.layout.network.tracks.map((t) => t.id))
            return {
              clock: g.clock,
              now: performance.now(),
              active: g.active,
              trains: g.layout.trains.map((t) => ({
                id: t.id,
                track: t.cursor.track,
                s: t.cursor.s,
                onTrack:
                  ids.has(t.cursor.track) && Number.isFinite(t.cursor.s) && t.cursor.s >= -0.01,
                speed: t.speed,
                throttle: t.throttle,
              })),
            }
          })
          // Every train under power has to move, not only the one on the controller.
          for (const t of state.trains) {
            if (!t.onTrack) ok(false, `${key}: ${t.id} left the network`, t)
            const pos = `${t.track}:${t.s.toFixed(1)}`
            const was = stills.get(t.id)
            const count = was?.pos === pos && t.throttle > 0 ? was.count + 1 : 0
            stills.set(t.id, { pos, count })
            if (count >= 4) stalled = true
          }
          const active = state.trains.find((t) => t.id === state.active) ?? state.trains[0]
          if (!laps.length || laps.at(-1).track !== active.track)
            laps.push({ track: active.track, clock: Number(state.clock.toFixed(1)) })
          report.samples.push({
            t: Math.round((Date.now() - started) / 1000),
            tag: `run-${key}`,
            kmh,
            clock: state.clock,
            now: state.now,
            trains: state.trains,
          })
        } else {
          standing = kmh === 0 ? standing + 1 : 0
          if (standing >= 4) stalled = true
          report.samples.push({
            t: Math.round((Date.now() - started) / 1000),
            tag: `run-${key}`,
            kmh,
          })
        }
        if (stalled) {
          ok(false, `${key}: a train stood still for a minute under power`)
          await shot(`run-${key}-stall`)
          break
        }
        if (n % 8 === 0) await sample(`run-${key}-${Math.round((Date.now() - t0) / 60000)}min`)
      }
      report.laps[key] = laps
      // Sim time against wall time shows a slowdown that frame rate alone would hide.
      if (probe) {
        const seen = report.samples.filter((s) => s.tag === `run-${key}` && s.clock !== undefined)
        const sim = seen.at(-1).clock - seen[0].clock
        const wall = (seen.at(-1).now - seen[0].now) / 1000 || 1
        ok(Math.abs(sim / wall - 1) <= 0.01, `${key}: simulation is within 1 % of wall time`, {
          ratio: Number((sim / wall).toFixed(3)),
        })
      }
      ok(!stalled, `${key}: every train ran for ${minutes} minutes without stalling`)
      await shot(`run-${key}-end`)
      await sample(`run-${key}-end`)
    }
  }

  // ---------------------------------------------------------------- q1
  // Plan section 5.2: Laurel Gap against Wintertal in the same run. Each layout is measured from
  // a fresh page, so neither inherits the other's live objects.
  if (phases.includes('q1')) {
    report.phase = 'q1'
    const q1 = { layouts: {} }
    report.q1 = q1
    const views = ['follow', 'cab', 'trackside', 'overview', 'macro']
    const look = async (i, ms = 5000) => {
      await page.keyboard.press(String(i + 1))
      await after(ms)
    }
    for (const [id, name] of [
      ['wintertal', 'Wintertal'],
      ['laurelgap', 'Laurel Gap'],
    ]) {
      await page.reload()
      await ready()
      if (quality) await setQuality(quality)
      await openLayout(id, name)
      // Pause at once, so the still counts are of the trains where the layout opens them.
      await tap(page.getByRole('button', { name: 'Pause', exact: true }))
      const out = { paused: {}, running: {}, fps: {} }
      q1.layouts[id] = out
      for (let i = 0; i < views.length; i++) await look(i, 2000)
      out.gl = await settle()
      for (let i = 0; i < views.length; i++) {
        await look(i)
        out.paused[views[i]] = await drawCost()
        note(`${id} paused ${views[i]}: ${JSON.stringify(out.paused[views[i]])}`)
        await shot(`q1-${id}-${views[i]}`)
      }
      await tap(page.getByRole('button', { name: 'Resume', exact: true }))
      const trains = id === 'laurelgap' ? [0, 1] : [0]
      for (const train of trains) {
        if (trains.length > 1) await drive(train)
        for (let i = 0; i < views.length; i++) {
          const tag = trains.length > 1 ? `${views[i]}-train${train + 1}` : views[i]
          await look(i)
          // Three frame-rate windows a camera, and six draw counts as the train moves on.
          const windows = []
          for (let k = 0; k < 3; k++) windows.push(await sample(`${id}-${tag}-${k + 1}`))
          const mid = (key) => windows.map((w) => w[key]).sort((a, b) => a - b)[1]
          out.fps[tag] = { medianFps: mid('medianFps'), p95Ms: mid('p95Ms') }
          const costs = []
          for (let k = 0; k < 6; k++) {
            await after(3000)
            costs.push(await drawCost())
          }
          out.running[tag] = {
            calls: Math.max(...costs.map((c) => c.calls)),
            triangles: Math.max(...costs.map((c) => c.triangles)),
            pixels: costs.at(-1).pixels,
          }
          note(`${id} ${tag}: ${JSON.stringify({ ...out.fps[tag], ...out.running[tag] })}`)
        }
      }
      out.glAfter = await settle()
    }

    const wintertal = q1.layouts.wintertal
    const gap = q1.layouts.laurelgap
    for (const [key, limit] of [
      ['textures', wintertal.gl.textures + 12],
      ['buffers', Math.floor(wintertal.gl.buffers * 1.3)],
      ['programs', wintertal.gl.programs + 8],
    ])
      ok(gap.gl[key] <= limit, `Laurel Gap ${key} within the limit`, {
        wintertal: wintertal.gl[key],
        laurelgap: gap.gl[key],
        limit,
      })
    for (const state of ['paused', 'running'])
      for (const [tag, cost] of Object.entries(gap[state])) {
        const base = wintertal[state][tag.replace(/-train\d$/, '')]
        for (const key of ['calls', 'triangles'])
          ok(cost[key] <= base[key] * 1.3, `${tag} ${state} ${key} within 1.3 × Wintertal`, {
            wintertal: base[key],
            laurelgap: cost[key],
            ratio: Number((cost[key] / base[key]).toFixed(2)),
          })
      }
    const phone = profileName === 'phone'
    for (const [tag, rate] of Object.entries(gap.fps)) {
      if (phone) ok(rate.medianFps >= 45, `${tag}: median at least 45 fps on a phone`, rate)
      else if (/^(overview|follow)/.test(tag))
        ok(rate.medianFps >= 55 && rate.p95Ms <= 25, `${tag}: median 55 fps, p95 25 ms`, rate)
    }

    // Churn between the two, once each layout and camera has built its lasting resources.
    await page.reload()
    await ready()
    if (quality) await setQuality(quality)
    const pair = [
      ['wintertal', 'Wintertal'],
      ['laurelgap', 'Laurel Gap'],
    ]
    const visit = async (i) => {
      const [id, name] = pair[i % 2]
      await openLayout(id, name)
      for (const key of ['2', '3', '4', '5', '1']) {
        await page.keyboard.press(key)
        await after(700)
      }
    }
    for (let i = 0; i < 4; i++) await visit(i)
    await visit(0)
    await settle()
    const seen = [await sample('q1-churn-0-wintertal', { collect: true })]
    // Odd switches leave Laurel Gap on the table and even ones Wintertal.
    for (let i = 1; i <= cycles; i++) {
      await visit(i)
      if (i % 4 === 1 || i % 4 === 0) {
        await settle()
        seen.push(await sample(`q1-churn-${i}-${pair[i % 2][0]}`, { collect: true }))
      }
      const text = await lostText()
      if (text) {
        ok(false, `graphics context lost after ${i} switches`, { text })
        break
      }
    }
    q1.churn = seen.map(({ tag, heapMB, gl }) => ({ tag, heapMB, gl }))
    for (const [id, name] of pair) {
      const same = seen.filter((s) => s.tag.endsWith(id))
      const grew = Object.fromEntries(
        ['textures', 'buffers', 'programs'].map((k) => [k, same.at(-1).gl[k] - same[0].gl[k]]),
      )
      ok(
        grew.textures <= 2 && grew.buffers <= 10 && grew.programs <= 1,
        `${name}: live WebGL objects stay flat across ${cycles} switches`,
        grew,
      )
    }
    const home = seen.filter((s) => s.tag.endsWith('wintertal'))
    if (home[0].heapMB && home.at(-1).heapMB)
      ok(Math.abs(home.at(-1).heapMB - home[0].heapMB) <= 10, 'heap back within 10 MB', {
        from: home[0].heapMB,
        to: home.at(-1).heapMB,
        peak: Math.max(...seen.map((s) => s.heapMB)),
      })
  }
} catch (error) {
  ok(false, `stopped: ${error.message.split('\n')[0]}`)
  await shot(`stopped-${report.phase}`).catch(() => {})
} finally {
  report.errors = errors
  report.origins = [...origins]
  const foreign = report.origins.filter((o) => o !== new URL(url).origin)
  report.phase = 'end'
  ok(!errors.length, 'no page errors', errors.slice(0, 5))
  ok(!foreign.length, 'no requests to other origins', foreign)
  report.durationS = Math.round((Date.now() - started) / 1000)
  report.failures = failures
  save()
  await browser.close()
}
process.exit(failures ? 1 : 0)
