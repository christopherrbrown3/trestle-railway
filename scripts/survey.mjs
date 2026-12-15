// Interface survey of a static production build, driven only through the visible interface.
// Captures each state and measures hit targets, overlaps, clipping, truncation and the
// keyboard path. Serve `npm run build` first, for example with
//   npx vite preview --host 127.0.0.1 --port 4275 --strictPort
// Usage: node scripts/survey.mjs [webkit|chrome|chromium] [label] [viewport names...]
//   webkit    Playwright WebKit (default)
//   chrome    the installed Google Chrome, with Metal ANGLE on macOS
//   chromium  Playwright's own Chromium build
// Viewports: desktop, phone, phone-land, ipad, ipad-land (default: all).
// TRESTLE_URL overrides the address, default http://127.0.0.1:4275/.
// Writes captures and report.json to output/ui/<label>/ and exits non-zero if any viewport failed.
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium, webkit } from '@playwright/test'

const usage =
  'Usage: node scripts/survey.mjs [webkit|chrome|chromium] [label] [desktop|phone|phone-land|ipad|ipad-land ...]'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const base = new URL(process.env.TRESTLE_URL || 'http://127.0.0.1:4275/').href

const viewports = [
  { name: 'desktop', width: 1366, height: 850, touch: false },
  { name: 'phone', width: 390, height: 844, touch: true, mobile: true, dpr: 3 },
  { name: 'phone-land', width: 844, height: 390, touch: true, mobile: true, dpr: 3 },
  { name: 'ipad', width: 820, height: 1180, touch: true, dpr: 2 },
  { name: 'ipad-land', width: 1180, height: 820, touch: true, dpr: 2 },
]

const fail = (message) => {
  console.error(message)
  process.exit(2)
}

const [engine = 'webkit', label = 'run', ...only] = process.argv.slice(2)
if (!['webkit', 'chrome', 'chromium'].includes(engine)) fail(`Unknown browser "${engine}". ${usage}`)
if (!/^[\w.-]+$/.test(label) || label.startsWith('.'))
  fail(`Use letters, digits, dots, dashes or underscores for the label "${label}". ${usage}`)
const unknown = only.filter((name) => !viewports.some((v) => v.name === name))
if (unknown.length) fail(`Unknown viewport ${unknown.join(', ')}. ${usage}`)
const chosen = viewports.filter((v) => !only.length || only.includes(v.name))

/** Fail early with a useful message when nothing is serving the build. */
async function reachable(url) {
  try {
    const response = await fetch(url)
    if (!response.ok) throw Error(`HTTP ${response.status}`)
  } catch (error) {
    fail(
      `Cannot load ${url} (${error.cause?.code ?? error.message}). Run npm run build and serve dist, or set TRESTLE_URL.`,
    )
  }
}

function launch(name) {
  if (name === 'webkit') return webkit.launch({ headless: true })
  if (name === 'chromium') return chromium.launch({ headless: true })
  const args = ['--ignore-gpu-blocklist']
  if (process.platform === 'darwin') args.push('--use-angle=metal')
  return chromium.launch({ channel: 'chrome', headless: true, args })
}

// Measure every visible control: hit size, overlap with other controls and clipping by the window.
const measure = ({ minSide }) => {
  const visible = (e) => {
    const r = e.getBoundingClientRect()
    if (!r.width || !r.height) return false
    const s = getComputedStyle(e)
    if (s.visibility === 'hidden' || s.display === 'none' || Number(s.opacity) === 0) return false
    return !e.closest('[hidden]') && !e.closest('#loading')
  }
  const name = (e) =>
    e.getAttribute('aria-label') ||
    e.getAttribute('title') ||
    e.textContent.trim().slice(0, 28) ||
    e.id ||
    e.tagName
  const dialog = document.querySelector('#modal')
  const scope = dialog.open ? [dialog] : [document.querySelector('#app')]
  const controls = scope.flatMap((root) =>
    [...root.querySelectorAll('button, input, select, [role=slider], a[href], summary')].filter(
      visible,
    ),
  )
  const rects = controls.map((e) => ({ e, r: e.getBoundingClientRect(), n: name(e) }))
  const small = rects
    .filter(({ r, e }) => Math.min(r.width, r.height) < minSide && e.type !== 'file')
    .map(({ n, r }) => `${n} ${Math.round(r.width)}x${Math.round(r.height)}`)
  const clipped = rects
    .filter(
      ({ r }) =>
        r.left < -0.5 || r.top < -0.5 || r.right > innerWidth + 0.5 || r.bottom > innerHeight + 0.5,
    )
    .filter(
      ({ e }) => !dialog.open || !dialog.contains(e) || dialog.scrollHeight <= dialog.clientHeight,
    )
    .map(
      ({ n, r }) =>
        `${n} [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}]`,
    )
  const overlaps = []
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const a = rects[i]
      const b = rects[j]
      if (a.e.contains(b.e) || b.e.contains(a.e)) continue
      const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left)
      const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top)
      if (w > 2 && h > 2) overlaps.push(`${a.n} × ${b.n} (${Math.round(w)}x${Math.round(h)})`)
    }
  // Casings that collide with each other (panels, not just buttons).
  const panels = [...document.querySelectorAll('#app .casing, #popover, #notice')].filter(visible)
  const panelHits = []
  for (let i = 0; i < panels.length; i++)
    for (let j = i + 1; j < panels.length; j++) {
      const a = panels[i].getBoundingClientRect()
      const b = panels[j].getBoundingClientRect()
      if (panels[i].contains(panels[j]) || panels[j].contains(panels[i])) continue
      const w = Math.min(a.right, b.right) - Math.max(a.left, b.left)
      const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
      if (w > 1 && h > 1)
        panelHits.push(
          `${panels[i].id || panels[i].className} × ${panels[j].id || panels[j].className}`,
        )
    }
  const truncated = [
    ...document.querySelectorAll('#app span, #app label, #modal span, #modal h2, #modal h3'),
  ]
    .filter(visible)
    .filter((e) => e.scrollWidth > e.clientWidth + 1)
    .map((e) => e.textContent.trim().slice(0, 30))
  const bg = dialog.open ? getComputedStyle(dialog).backgroundColor : undefined
  return {
    controls: rects.length,
    small,
    overlaps,
    panelHits,
    clipped,
    truncated,
    dialogBackground: bg,
    dialogClass: dialog.className,
  }
}

// Count each control once. Moving focus into browser chrome and around again
// can otherwise hide skipped controls. Include enabled buttons even with tabindex=-1.
async function surveyFocus(page, result) {
  const controls = page.locator(
    '#app :is(button, input, select, [role=slider], a[href], summary):visible:not(:disabled)',
  )
  const count = await controls.count()
  if (!count) throw Error('No operating controls found')
  const key = engine === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab'
  result.focusKey = key
  const step = async (chord) => {
    await page.keyboard.press(chord)
    const stop = await controls.evaluateAll((items) => {
      const e = document.activeElement
      const index = items.indexOf(e)
      if (index < 0) return null
      const name = e.getAttribute('aria-label') || e.id || e.tagName
      const s = getComputedStyle(e)
      const r = e.getBoundingClientRect()
      const ring =
        s.outlineStyle !== 'none' &&
        Number.parseFloat(s.outlineWidth) > 0 &&
        s.outlineColor !== 'rgba(0, 0, 0, 0)'
      const inView =
        r.left >= -0.5 &&
        r.top >= -0.5 &&
        r.right <= innerWidth + 0.5 &&
        r.bottom <= innerHeight + 0.5
      return { index, name, ring, inView }
    })
    if (!stop) throw Error(`Focus left the desk after ${result.focus.length} of ${count} controls`)
    if (!stop.ring) throw Error(`Missing focus ring on ${stop.name}`)
    if (!stop.inView) throw Error(`Offscreen focus on ${stop.name}`)
    return stop
  }
  const order = []
  for (let i = 0; i < count; i++) {
    const { index, name } = await step(key)
    if (order.includes(index)) throw Error(`Focus returned to ${name} before reaching every control`)
    order.push(index)
    result.focus.push(name)
  }
  for (let i = order.length - 2; i >= 0; i--) {
    const { index } = await step(`Shift+${key}`)
    if (index !== order[i]) throw Error(`Reverse traversal missed ${result.focus[i]}`)
  }
}

async function survey(browser, vp, out, report) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    deviceScaleFactor: vp.dpr ?? 1,
    hasTouch: vp.touch,
    isMobile: vp.mobile,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const result = { states: {}, errors, focus: [] }
  report.viewports[vp.name] = result
  const min = vp.touch ? 44 : 24
  const state = async (key) => {
    await page.waitForTimeout(450)
    await page.screenshot({ path: join(out, `${vp.name}-${key}.png`) })
    result.states[key] = await page.evaluate(measure, { minSide: min })
    console.log(vp.name, key, JSON.stringify(result.states[key]).slice(0, 400))
  }
  const press = (sel) =>
    vp.touch ? page.locator(sel).first().tap() : page.locator(sel).first().click()
  const closeDialog = async () => {
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('#modal').open)
  }
  try {
    await page.goto(base)
    await page.waitForFunction(
      () => document.querySelector('#railway')?.dataset.ready === 'true',
      null,
      { timeout: 180000 },
    )
    await page.waitForTimeout(2500)
    await state('home')
    await press('[data-action=menu]')
    await state('menu')
    await press('#popover [data-action=settings]')
    await page.locator('#modal[open]').waitFor()
    await state('settings')
    const menuKey = page.locator('[data-action=menu]')
    if (await menuKey.isVisible()) throw Error('Settings should clear the instruments')
    if (await page.locator('#power').isVisible()) throw Error('Throttle shows behind settings')
    const panel = page.locator('#modal')
    if (await panel.evaluate((el) => el.scrollHeight > el.clientHeight + 1))
      throw Error('Picture settings needs scrolling at this viewport')
    result.settingsText = await page.locator('#modal').innerText()
    await closeDialog()
    await menuKey.waitFor({ state: 'visible' })
    await page.locator('#power').waitFor({ state: 'visible' })
    await press('[data-action=cameras]')
    await state('cameras')
    await press('#popover [data-action=view-1]')
    await page.waitForTimeout(1200)
    await state('cab')
    await press('[data-action=dispatch]')
    await state('dispatch')
    await page.keyboard.press('Escape')
    await press('[data-action=time]')
    await state('time')
    await page.keyboard.press('Escape')
    await press('[data-action=layouts]')
    await page.locator('#modal[open]').waitFor()
    await state('layouts')
    await closeDialog()
    await press('[data-action=menu]')
    await press('#popover [data-action=save]')
    await page.locator('#modal[open]').waitFor()
    await state('save')
    await closeDialog()
    await press('[data-action=build]')
    await page.waitForFunction(() => !document.querySelector('#workshop').hidden)
    await page.waitForTimeout(1500)
    await state('build')
    await press('[data-action=ed-tool-scenery]')
    await state('build-scenery')
    await press('[data-action=ed-tool-trains]')
    await state('build-trains')
    await press('[data-action=menu]')
    await press('#popover [data-action=help]')
    await page.locator('#modal[open]').waitFor()
    await state('build-help')
    await closeDialog()
    await press('[data-action=drive]')
    await page.waitForTimeout(800)
    if (!vp.touch) {
      // Keyboard path from the page start: every stop should show a visible focus ring.
      await page.mouse.click(5, 5)
      await page.evaluate(() => document.activeElement?.blur())
      await surveyFocus(page, result)
      await state('focus')
    }
  } catch (e) {
    result.failure = e.message.split('\n')[0]
    console.log(vp.name, 'FAILED', result.failure)
    await page.screenshot({ path: join(out, `${vp.name}-failure.png`) }).catch(() => {})
  } finally {
    await context.close().catch(() => {})
  }
  return !result.failure
}

await reachable(base)
const out = join(root, 'output', 'ui', label)
mkdirSync(out, { recursive: true })
let browser
try {
  browser = await launch(engine)
} catch (error) {
  fail(
    `Could not start ${engine}: ${error.message.split('\n')[0]}. Install it with npx playwright install, or choose another browser.`,
  )
}
const report = {
  engine,
  version: browser.version(),
  platform: `${process.platform} ${process.arch}`,
  url: base,
  label,
  viewports: {},
}
try {
  for (const vp of chosen) if (!(await survey(browser, vp, out, report))) process.exitCode = 1
} finally {
  writeFileSync(join(out, 'report.json'), JSON.stringify(report, null, 1))
  await browser.close()
}
console.log(`Report and captures in ${out}`)
