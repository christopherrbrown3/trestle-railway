// Check a production build in an ordinary Safari tab, without Remote Automation.
// A temporary loopback origin adds a driver to the HTML only. Bundles are served unchanged.
//
// Usage: node scripts/check-safari.mjs [build folder] [--webkit]
//
// It also compares Laurel Gap with Wintertal (plan section 5.2): frame rate, and draw calls and
// triangles at the five cameras, at the window's size and Auto quality. Until the gallery lists
// Laurel Gap the check imports src/world/laurelgap.ts from this checkout, which only a build
// that shows unready work accepts (vite build --mode q1). A production build refuses it, and the
// report then says Laurel Gap was skipped.
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createTrestleServer, HOST } from './launcher.mjs'

// A blank control on this same temporary origin distinguishes browser add-ons
// from resources introduced by the game. No URLs from the profile are saved.
function baseline() {
  setTimeout(() => {
    const origins = performance
      .getEntriesByType('resource')
      .filter((e) => /^https?:/.test(e.name) && new URL(e.name).origin !== location.origin)
      .map((e) => new URL(e.name).origin)
    sessionStorage.setItem('control', JSON.stringify([...new Set(origins)]))
    location.replace(location.pathname)
  }, 2500)
}

async function probe() {
  // Count draw calls and triangles as three's renderer.info does. This runs before the game's
  // script makes its context.
  const draws = { calls: 0, triangles: 0 }
  const gl2 = window.WebGL2RenderingContext.prototype
  for (const [name, read] of [
    ['drawArrays', (a) => [a[0], a[2], 1]],
    ['drawElements', (a) => [a[0], a[1], 1]],
    ['drawArraysInstanced', (a) => [a[0], a[2], a[3]]],
    ['drawElementsInstanced', (a) => [a[0], a[1], a[4]]],
    ['drawRangeElements', (a) => [a[0], a[3], 1]],
  ]) {
    const draw = gl2[name]
    gl2[name] = function (...a) {
      const [mode, n, instances] = read(a)
      draws.calls++
      // 4 is TRIANGLES, 5 a strip and 6 a fan.
      if (mode === 4) draws.triangles += (n / 3) * instances
      else if (mode === 5 || mode === 6) draws.triangles += (n - 2) * instances
      return draw.apply(this, a)
    }
  }
  const $ = (query) => document.querySelector(query)
  const start = performance.now()
  const name = `Lake loop ${location.pathname.slice(1, 8)}`
  const errors = []
  const checks = []
  window.addEventListener('error', (e) => errors.push(e.message || 'Resource failed'))
  window.addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)))
  const send = async (key, body) => {
    const res = await fetch(`${location.pathname}/${key}`, { method: 'POST', body })
    if (!res.ok) throw Error(`Could not save ${key}`)
  }
  const log = async (message) => send('log', message)
  const after = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  const frame = () => new Promise(requestAnimationFrame)
  const check = (test, item) => {
    if (!test) throw Error(`Failed ${item}`)
    checks.push(item)
  }
  const until = async (fn, label) => {
    const begin = performance.now()
    while (!fn()) {
      if (performance.now() - begin > 45000) throw Error(`Waiting for ${label}`)
      await after(40)
    }
  }
  const press = async (selector) => {
    await until(() => $(selector)?.getClientRects().length && !$(selector).disabled, selector)
    $(selector).click()
    await frame()
  }
  const control = (action) => press(`[data-action="${action}"]`)
  const canvas = () => $('#railway')
  const stats = async () => {
    for (let i = 0; i < 35; i++) await frame()
    const intervals = []
    let prev = await frame()
    for (let i = 0; i < 150; i++) {
      const now = await frame()
      intervals.push(now - prev)
      prev = now
    }
    intervals.sort((a, b) => a - b)
    const mean = intervals.reduce((s, n) => s + n, 0) / intervals.length
    return {
      pixels: [canvas().width, canvas().height],
      visible: document.visibilityState,
      fps: Number((1000 / mean).toFixed(1)),
      medianMs: intervals[74],
      p95Ms: intervals[142],
      longestMs: intervals.at(-1),
    }
  }
  /** The median draw calls and triangles of fifteen pictures, shadow and lens passes included. */
  const drawCost = async () => {
    await frame()
    let { calls, triangles } = draws
    const c = []
    const t = []
    for (let i = 0; i < 15; i++) {
      await frame()
      c.push(draws.calls - calls)
      t.push(draws.triangles - triangles)
      ;({ calls, triangles } = draws)
    }
    const mid = (list) => list.sort((a, b) => a - b)[7]
    return { calls: mid(c), triangles: Math.round(mid(t)) }
  }
  /** Wait until detail files have loaded: nothing new fetched for five seconds. */
  const settle = async () => {
    let seen = -1
    for (let i = 0; i < 18; i++) {
      const now = performance.getEntriesByType('resource').length
      if (now === seen) return
      seen = now
      await after(5000)
    }
  }
  /** Each camera's draw cost, and three frame-rate windows where the plan sets a limit. */
  const survey = async (label) => {
    if ($('#desk').classList.contains('paused')) await control('pause')
    const out = {}
    for (const [i, view] of ['follow', 'cab', 'trackside', 'overview', 'macro'].entries()) {
      await control('cameras')
      await control(`view-${i}`)
      await after(1500)
      if (i === 0) await settle()
      await after(3500)
      out[view] = await drawCost()
      if (view === 'follow' || view === 'overview') {
        out[view].windows = [await stats(), await stats(), await stats()]
        const median = (list) => list.sort((a, b) => a - b)[1]
        out[view].medianFps = Number(
          (1000 / median(out[view].windows.map((w) => w.medianMs))).toFixed(1),
        )
        out[view].p95Ms = median(out[view].windows.map((w) => w.p95Ms))
      }
      await log(`${label} ${view}: ${JSON.stringify({ ...out[view], windows: undefined })}`)
      await capture(`${label}-${view}`)
    }
    return out
  }
  /** Open Laurel Gap from its card, or from its file where the gallery does not list it yet. */
  const openLaurelGap = async () => {
    await control('layouts')
    await until(() => $('[data-collection=browse]'), 'gallery')
    const card = $('[data-choice=builtin][data-id=laurelgap]')
    if (card) card.click()
    else {
      const files = new DataTransfer()
      const json = await (await fetch(`${location.pathname}/laurelgap.json`)).text()
      files.items.add(new File([json], 'laurel-gap.json', { type: 'application/json' }))
      const input = $('body > input[type=file]')
      input.files = files.files
      input.dispatchEvent(new Event('change'))
    }
    const refused = () => document.body.textContent.includes('could not be imported')
    await until(() => refused() || $('#world').textContent === 'Laurel Gap', 'Laurel Gap')
    if (refused()) return false
    await until(() => !$('#modal').open, 'Laurel Gap open')
    return true
  }
  const capture = async (key) => {
    await frame()
    await frame()
    const jpeg = canvas().toDataURL('image/jpeg', 0.91)
    check(jpeg.length > 12000, `nonempty canvas ${key}`)
    await send(key, jpeg.split(',')[1])
    return jpeg
  }
  let savedId
  const controlOrigins = JSON.parse(sessionStorage.getItem('control') || '[]')
  const external = () =>
    performance
      .getEntriesByType('resource')
      .filter((e) => /^https?:/.test(e.name) && new URL(e.name).origin !== location.origin)
      .map((e) => new URL(e.name).origin)
  function network(result) {
    const remote = external()
    result.controlOrigins = controlOrigins.length
    result.extraOrigins = [
      ...new Set(remote.filter((origin) => !controlOrigins.includes(origin))),
    ].length
    result.matchesControl = remote.filter((origin) => controlOrigins.includes(origin)).length
    check(result.extraOrigins === 0, 'no additional remote origins')
  }
  try {
    const returning = sessionStorage.getItem(name) === 'saved'
    const result = {
      userAgent: navigator.userAgent,
      window: [innerWidth, innerHeight],
      dpr: devicePixelRatio,
      returning,
      checks,
      errors,
    }
    await log(`Loading ${returning ? 'saved loop' : 'Lichtensee'}`)
    await until(() => canvas()?.dataset.ready === 'true', 'startup')
    result.firstFrameMs = Math.round(performance.now() - start)
    result.resourcesMs = Math.round(
      Math.max(
        0,
        ...performance
          .getEntriesByType('resource')
          .filter((e) => e.name.startsWith(`${location.origin}/`))
          .map((e) => e.responseEnd),
      ),
    )
    await log(`Ready after ${result.firstFrameMs}ms, resources by ${result.resourcesMs}ms`)
    await until(() => $('#loading').hidden, 'reveal')
    check(!('trestle' in window), 'no test hook')
    check(canvas().dataset.renderer === 'webgl2', 'WebGL 2')
    check($('#world').textContent === 'Lichtensee', 'Lichtensee loaded')
    if (!returning) {
      result.summer = await stats()
      const first = await capture('viaduct')
      const speed = () => Number($('#speed').textContent)
      const power = $('#power')
      const initial = speed()
      power.value = '68'
      power.dispatchEvent(new Event('input', { bubbles: true }))
      await until(() => speed() >= initial + 2, 'acceleration')
      await control('pause')
      check($('#desk').classList.contains('paused'), 'pause')
      const held = speed()
      await after(400)
      check(held === speed(), 'paused speed holds')
      await control('pause')
      check(first !== (await capture('running')), 'moving scene')
      await control('cameras')
      await control('view-1')
      await control('time')
      await control('hour-1')
      await after(1550)
      await capture('driver')
      await log('Building a passing loop')
      await control('layouts')
      // The server is holding the two JPEGs. Test the first state before unblocking them.
      const cards = '#modal .gallery:first-of-type .frame'
      const drawn = (query) =>
        [...document.querySelectorAll(query)].filter((e) => e.getBoundingClientRect().width > 0)
          .length
      // Laurel Gap adds one plan and one photograph wherever the gallery lists it.
      const extra = $('[data-choice=builtin][data-id=laurelgap]') ? 1 : 0
      check(drawn(`${cards} svg.plan`) === 3 + extra, 'plans while route photographs wait')
      await send('photos', '')
      await until(() => drawn(`${cards} svg.plan`) === 1, 'route photographs')
      check(drawn(`${cards} img`) === 2 + extra, 'route photographs replaced their plans')
      await press('[data-choice=blank]')
      await control('ed-preset-passing')
      await control('ed-undo')
      await control('ed-redo')
      await until(() => !$('[data-action=ed-undo]').disabled, 'redo')
      check(!$('#workshop').hidden, 'editing the preset')
      await capture('circuit')
      await control('ed-tool-track')
      check(drawn('.ed-tray [data-action=ed-shape-curve]') === 1, 'track choices have layout')
      await control('ed-tool-scenery')
      check(drawn('.ed-mark svg') === 17, 'scenery marks while the sheet waits')
      await control('ed-kind-larch')
      check($('[data-action=ed-kind-larch]').getAttribute('aria-pressed') === 'true', 'select Larch')
      await send('plates', '')
      await until(() => $('#workshop').dataset.plates === 'ready', 'scenery sheet')
      check(
        drawn('.ed-mark svg') === 0 && drawn('.ed-palette button') === 17,
        'scenery sheet replaced the marks',
      )
      await control('ed-tool-select')
      await control('menu')
      await control('save')
      await until(() => $('input[name=name]'), 'save form')
      $('input[name=name]').value = name
      await press('#modal [type=submit]')
      await until(() => $('#world').textContent === name && !$('#modal').open, 'saved name')
      check(
        Object.keys(localStorage).some(
          (k) => k.startsWith('trestle.layout.') && localStorage.getItem(k).includes(name),
        ),
        'layout persisted',
      )
      check(!errors.length, 'no runtime errors before reload')
      network(result)
      await send('before', JSON.stringify(result))
      sessionStorage.setItem(name, 'saved')
      location.reload()
      return
    }
    await control('layouts')
    const entry = () =>
      Array.from(document.querySelectorAll('[data-choice=open]')).find((b) =>
        b.textContent.includes(name),
      )
    await until(entry, 'saved card')
    savedId = entry().dataset.id
    entry().click()
    await until(() => $('#world').textContent === name && !$('#modal').open, 'reopen')
    check(!$('#power').disabled, 'train restored')
    await control('dispatch')
    check(document.querySelectorAll('[data-point]').length === 2, 'two switches restored')
    await control('dismiss')
    if ($('#desk').classList.contains('paused')) await control('pause')
    $('#power').value = '56'
    $('#power').dispatchEvent(new Event('input', { bubbles: true }))
    await until(() => Number($('#speed').textContent) > 0, 'reopened loop runs')
    await capture('reopened')
    await control('layouts')
    await press('[data-id=wintertal]')
    await until(() => $('#world').textContent === 'Wintertal' && !$('#modal').open, 'Wintertal')
    if ($('#desk').classList.contains('paused')) await control('pause')
    result.winter = await stats()
    await capture('winter')
    result.q1 = { wintertal: await survey('wintertal') }
    if (await openLaurelGap()) {
      result.q1.laurelgap = await survey('laurelgap')
      // Both trains move; the second one takes the controller for its own cameras.
      await control('dispatch')
      await control('train-1')
      result.q1.coal = await survey('coal')
    } else {
      result.q1.laurelgap = 'skipped: this build does not show Laurel Gap'
      $('#modal').close()
    }
    await control('layouts')
    await press('[data-id=wintertal]')
    await until(() => $('#world').textContent === 'Wintertal' && !$('#modal').open, 'Wintertal')
    if ($('#desk').classList.contains('paused')) await control('pause')
    await control('cameras')
    await control('view-1')
    await control('time')
    await control('hour-2')
    await after(1680)
    await capture('night')
    await control('layouts')
    const remove = Array.from(document.querySelectorAll('[data-choice=remove]')).find(
      (b) => b.dataset.id === savedId,
    )
    if (!remove) throw Error('Missing test card')
    remove.click()
    await press('#modal .danger[data-choice=remove]')
    await until(() => !entry(), 'test layout removed')
    check(!localStorage.getItem(`trestle.layout.${savedId}`), 'test layout cleaned up')
    sessionStorage.removeItem(name)
    check(!errors.length, 'no runtime errors after reload')
    network(result)
    sessionStorage.removeItem('control')
    await send('after', JSON.stringify(result))
    document.title = 'Trestle checks passed'
    await send('done', 'OK')
  } catch (e) {
    await send(
      'error',
      JSON.stringify({
        message: String(e),
        trace: e.stack,
        errors,
        checks,
        controlCount: controlOrigins.length,
        unknownCount: external().filter((origin) => !controlOrigins.includes(origin)).length,
        ui: document.body.textContent.slice(0, 700),
      }),
    )
  }
}

const root = process.argv.slice(2).find((arg) => !arg.startsWith('--')) || 'dist'
const emulated = process.argv.includes('--webkit')
const dir = `output/${emulated ? 'webkit-rehearsal' : 'native-safari'}`
await mkdir(dir, { recursive: true })
const html = await readFile(join(root, 'index.html'), 'utf8')
const server = await createTrestleServer(root)
const { laurelgap } = await import('../src/world/laurelgap.ts')
const { encodeLayout } = await import('../src/library/layout.ts')
const laurel = encodeLayout(laurelgap())
const path = `/${randomUUID()}`
const [serve] = server.listeners('request')
server.removeListener('request', serve)
// Only delay optional art in this temporary check. No timers or test hooks in the game.
const photos = Promise.withResolvers()
const plates = Promise.withResolvers()
let url
const { promise, resolve, reject } = Promise.withResolvers()
server.on('request', async (req, res) => {
  const refuse = () => {
    res.writeHead(400)
    res.end()
  }
  if (req.headers.host !== url.host) return refuse()
  if (req.url === `${path}?baseline` && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' })
    return res.end(
      `<!doctype html><title>Trestle · Browser check</title><script>(${baseline.toString()})()</script><p>Checking the browser before Trestle loads…</p>`,
    )
  }
  if (req.url === `${path}/laurelgap.json` && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
    return res.end(laurel)
  }
  if (req.url === path && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' })
    return res.end(html.replace('<head>', `<head><script>(${probe.toString()})()</script>`))
  }
  if (req.method !== 'POST') {
    if (req.url.startsWith('/routes/')) await photos.promise
    if (req.url === '/scenery.png') await plates.promise
    return serve(req, res)
  }
  if (req.headers.origin !== url.origin || !req.url.startsWith(`${path}/`)) return refuse()
  const key = req.url.slice(path.length + 1)
  if (
    !/^(before|after|done|error|log|photos|plates|viaduct|running|driver|circuit|reopened|winter|night)$/.test(
      key,
    ) &&
    !/^(wintertal|laurelgap|coal)-(follow|cab|trackside|overview|macro)$/.test(key)
  )
    return refuse()
  try {
    let body = ''
    for await (const chunk of req) {
      body += chunk
      if (body.length > 6000000) return refuse()
    }
    if (key === 'photos') photos.resolve()
    else if (key === 'plates') plates.resolve()
    else if (['error', 'before', 'after'].includes(key)) {
      await writeFile(`${dir}/${key}.json`, `${JSON.stringify(JSON.parse(body), null, 2)}\n`)
      console.log(key, body)
    } else if (['log', 'done'].includes(key)) console.log(body)
    else {
      await writeFile(`${dir}/${key}.jpg`, Buffer.from(body, 'base64'))
      console.log(key, body.length)
    }
    res.end('OK')
    if (key === 'done') resolve()
    if (key === 'error') reject(Error('Browser checks failed'))
  } catch (e) {
    res.end()
    reject(e)
  }
})
server.listen(0, HOST)
await once(server, 'listening')
url = new URL(`http://${HOST}:${server.address().port}${path}?baseline`)
// The Laurel Gap comparison takes about three minutes of its own.
const timer = setTimeout(() => reject(Error('No complete report from browser')), 600000)
let browser
try {
  console.log(url.href)
  if (emulated) {
    const { webkit } = await import('playwright')
    browser = await webkit.launch()
    const page = await browser.newPage({ viewport: { width: 1366, height: 850 } })
    page.on('pageerror', (e) => console.error(e.message))
    await page.goto(url.href)
  }
  await promise
} finally {
  clearTimeout(timer)
  await browser?.close()
  server.close()
  server.closeAllConnections()
}
