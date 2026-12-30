// Save round trips, a modified Wintertal, driving and touch, all through the interface of a
// static production build. It has no test hooks, so state is read from exported files,
// browser storage and the visible interface. Serve `npm run build` first, for example with
//   npx vite preview --host 127.0.0.1 --port 4275 --strictPort
// Usage: node scripts/roundtrip.mjs [chrome|chromium]
//   chrome    the installed Google Chrome, with Metal ANGLE on macOS (default)
//   chromium  Playwright's own Chromium build
// The touch checks use Chrome DevTools touch input, so only Chromium-based browsers apply.
// TRESTLE_URL overrides the address, default http://127.0.0.1:4275/.
// Writes captures, exports and log.txt to output/ui/roundtrip/ and exits non-zero on any failure.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from '@playwright/test'

const usage = 'Usage: node scripts/roundtrip.mjs [chrome|chromium]'
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const base = new URL(process.env.TRESTLE_URL || 'http://127.0.0.1:4275/').href
const fail = (message) => {
  console.error(message)
  process.exit(2)
}
const [engine = 'chrome'] = process.argv.slice(2)
if (!['chrome', 'chromium'].includes(engine)) fail(`Unknown browser "${engine}". ${usage}`)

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
  if (name === 'chromium') return chromium.launch({ headless: true })
  const args = ['--ignore-gpu-blocklist']
  if (process.platform === 'darwin') args.push('--use-angle=metal')
  return chromium.launch({ channel: 'chrome', headless: true, args })
}

await reachable(base)
const out = join(root, 'output', 'ui', 'roundtrip')
mkdirSync(out, { recursive: true })
const log = []
const ok = (cond, msg) => {
  log.push(`${cond ? 'PASS' : 'FAIL'} ${msg}`)
  console.log(log.at(-1))
  if (!cond) process.exitCode = 1
}
let browser
try {
  browser = await launch(engine)
} catch (error) {
  fail(
    `Could not start ${engine}: ${error.message.split('\n')[0]}. Install it with npx playwright install, or choose another browser.`,
  )
}
log.push(`INFO ${engine} ${browser.version()} headless, ${process.platform} ${process.arch}, ${base}`)
const context = await browser.newContext({
  viewport: { width: 1366, height: 850 },
  acceptDownloads: true,
})
let page = await context.newPage()
const errors = []
const watch = (p) => p.on('pageerror', (e) => errors.push(e.message))
watch(page)
const dialog = () => page.locator('#modal')
const shot = (n) => page.screenshot({ path: join(out, `${n}.png`) })
const ready = async () => {
  await page.waitForFunction(
    () => document.querySelector('#railway')?.dataset.ready === 'true',
    null,
    { timeout: 180000 },
  )
  await page.waitForFunction(() => document.querySelector('#loading')?.hidden, null, {
    timeout: 30000,
  })
}
const idle = async () => {
  await page.waitForFunction(
    () => document.querySelector('#workshop')?.getAttribute('aria-busy') !== 'true',
    null,
    { timeout: 90000 },
  )
  await page.waitForTimeout(400)
}
const closed = () =>
  page.waitForFunction(() => !document.querySelector('#modal').open, null, { timeout: 60000 })
// Enter on a focused button presses it, so the crosshair needs the focus back on the page.
const blur = () => page.evaluate(() => document.activeElement?.blur())
const settle = () => page.waitForTimeout(450)
const world = () => page.locator('#world').textContent()
const shelf = () =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('trestle.layout.'))
      .map((k) => JSON.parse(localStorage.getItem(k).split('\n')[0]).name)
      .sort(),
  )
const menu = async (action) => {
  await page.locator('[data-action=menu]').click()
  await page.locator(`#popover [data-action=${action}]`).click()
}
const openLayouts = async () => {
  await page.locator('[data-action=layouts]').click()
  await dialog().locator('[data-collection=browse]').waitFor()
  await settle()
}
let exports = 0
/** Export the open layout through the gallery and read the file the browser saved. */
const exported = async (tag) => {
  await openLayouts()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog().locator('[data-choice=export]').click(),
  ])
  const path = join(out, `export-${++exports}-${tag}.json`)
  await download.saveAs(path)
  await page.keyboard.press('Escape')
  await closed()
  const layout = JSON.parse(readFileSync(path, 'utf8'))
  return {
    file: download.suggestedFilename(),
    layout,
    pieces: layout.pieces.length,
    tracks: layout.network.tracks.length,
    name: layout.name,
    trains: layout.trains.length,
    brushes: layout.land?.strokes?.length ?? JSON.stringify(layout.land ?? {}).length,
  }
}
const economy = async () => {
  await menu('settings')
  await dialog().locator('[data-action=level-economy]').click()
  await page.keyboard.press('Escape')
  await closed()
}
const saveAs = async (name, copy = false) => {
  await menu('save')
  await dialog().locator('input[name=name]').waitFor()
  if (name !== undefined) await page.fill('#modal input[name=name]', name)
  if (copy) await dialog().locator('[data-choice=copy]').click()
  else await page.keyboard.press('Enter')
  await closed()
}

try {
  await page.goto(base)
  await ready()
  await economy()

  // A. Blank board, a circuit and a pine; save, save as copy, undo and redo.
  await openLayouts()
  await dialog().locator('[data-choice=blank]').click()
  await closed()
  await page.locator('[data-action=ed-preset-passing]').click()
  await idle()
  await page.locator('[data-action=ed-tool-scenery]').click()
  await page.locator('[data-action=ed-kind-pine]').click()
  await blur()
  await page.keyboard.press('Enter')
  await idle()
  let s = await exported('blank-built')
  ok(
    s.pieces === 1 && s.tracks > 0 && s.trains === 1,
    `A: built a circuit (${s.tracks} tracks), a train and one pine`,
  )
  const built = s
  await saveAs('Round trip')
  await saveAs(undefined, true)
  ok((await world()) === 'Round trip copy', 'A: Save as copy renamed the open layout in the title')
  await page
    .locator('#app')
    .focus()
    .catch(() => {})
  await page.keyboard.press('ControlOrMeta+z')
  await idle()
  s = await exported('after-undo')
  ok(
    s.pieces === 0 && s.name === 'Round trip copy' && (await world()) === 'Round trip copy',
    `A: undo removed the pine and kept the copy name (${s.name})`,
  )
  await page.keyboard.press('ControlOrMeta+Shift+z')
  await idle()
  s = await exported('after-redo')
  ok(
    s.pieces === 1 && s.name === 'Round trip copy',
    `A: redo restored the pine and kept the copy name (${s.name})`,
  )
  await page.keyboard.press('ControlOrMeta+z')
  await idle()
  await menu('save')
  await dialog().locator('input[name=name]').waitFor()
  await page.waitForTimeout(700)
  const offered = await dialog().locator('input[name=name]').inputValue()
  ok(offered === 'Round trip copy', `A: the save sheet offers the copy name after undo (${offered})`)
  await shot('save-after-undo')
  await page.keyboard.press('Enter')
  await closed()
  ok(
    JSON.stringify(await shelf()) === JSON.stringify(['Round trip', 'Round trip copy']),
    `A: shelf holds the original and the copy, nothing renamed back (${await shelf()})`,
  )

  // B. Reload and reopen the copy.
  await page.goto(base)
  await ready()
  await economy()
  await openLayouts()
  await shot('gallery-after-reload')
  await dialog().locator('[data-choice=open]', { hasText: 'Round trip copy' }).click()
  await closed()
  await page.waitForFunction(
    () => document.querySelector('#world')?.textContent === 'Round trip copy',
    null,
    { timeout: 90000 },
  )
  s = await exported('reopened-copy')
  ok(
    s.pieces === 0 && s.tracks === built.tracks && s.trains === 1,
    'B: the reopened copy matches the saved state after a reload',
  )

  // A full-length name used to remove the whole suffix, so the search for
  // a free copy name repeated the same candidate forever.
  const longest = 'L'.repeat(120)
  const names = [
    longest,
    `${longest.slice(0, -5)} copy`,
    `${longest.slice(0, -7)} copy 2`,
    `${longest.slice(0, -7)} copy 3`,
  ]
  await saveAs(longest, true)
  await saveAs(undefined, true)
  await saveAs(undefined, true)
  await saveAs(undefined, true)
  const copies = await shelf()
  ok(
    (await world()) === names[3] && names.every((name) => copies.includes(name)),
    'B: three copies of a maximum-length name retain their numbers and the original',
  )

  // C. Modify Wintertal with scenery and a terrain stroke, save it, export it and reload.
  await openLayouts()
  await dialog().locator('[data-choice=builtin][data-id=wintertal]').click()
  await closed()
  await page.waitForFunction(
    () => document.querySelector('#world')?.textContent === 'Wintertal',
    null,
    { timeout: 90000 },
  )
  const original = await exported('wintertal-original')
  await page.locator('[data-action=build]').click()
  await idle()
  await page.waitForTimeout(1500)
  await shot('wintertal-build')
  await page.locator('[data-action=ed-tool-scenery]').click()
  // At full width every model fits. Exercise wheel scrolling on a narrower desktop.
  const tray = page.locator('.ed-shelf').first()
  const fits = await tray.evaluate((e) => {
    const bounds = e.getBoundingClientRect()
    const models = [...e.querySelectorAll('[data-action^="ed-kind-"]')]
    return (
      models.length > 0 &&
      models.every((m) => {
        const box = m.getBoundingClientRect()
        return box.width > 0 && box.left >= bounds.left && box.right <= bounds.right
      })
    )
  })
  ok(fits, 'C: every model fits on the full-width scenery shelf')
  const desktop = page.viewportSize()
  await page.setViewportSize({ width: 920, height: desktop.height })
  await page.waitForFunction(() => {
    const shelf = document.querySelector('.ed-shelf')
    return shelf && shelf.scrollWidth > shelf.clientWidth
  })
  const shelfBox = await tray.boundingBox()
  await page.mouse.move(shelfBox.x + shelfBox.width / 2, shelfBox.y + shelfBox.height / 2)
  await page.mouse.wheel(0, 1200)
  await page.waitForFunction(() => {
    const shelf = document.querySelector('.ed-shelf')
    return (
      shelf && shelf.scrollLeft > 0 && shelf.scrollLeft + shelf.clientWidth >= shelf.scrollWidth - 1
    )
  })
  const scrolled = await tray.evaluate((e) => e.scrollLeft)
  ok(scrolled > 0, `C: a mouse wheel scrolls the scenery shelf sideways (${scrolled}px)`)
  await shot('wintertal-shelf-scrolled')
  await page.setViewportSize(desktop)
  let placed = 0
  for (const kind of ['larch', 'lamp']) {
    await page.locator(`[data-action=ed-kind-${kind}]`).click()
    for (let tries = 0; tries < 6; tries++) {
      await blur()
      await page.keyboard.press('Enter')
      await idle()
      const now = await exported(`wintertal-${kind}-${tries}`)
      if (now.pieces > original.pieces + placed) {
        placed++
        break
      }
      // The crosshair was on track or on a piece, which Enter selects. Let that go, move the view a
      // little and try again.
      if (await page.locator('.ed-head').isVisible()) await page.keyboard.press('Escape')
      await page.keyboard.press('ArrowRight')
      await page.keyboard.press('ArrowDown')
      await page.waitForTimeout(500)
    }
  }
  await page.locator('[data-action=ed-tool-terrain]').click()
  await blur()
  await page.keyboard.press('Enter')
  await idle()
  const modified = await exported('wintertal-modified')
  ok(
    placed === 2 && modified.pieces === original.pieces + 2,
    `C: placed a larch and a lamp on Wintertal (${original.pieces} → ${modified.pieces} pieces)`,
  )
  ok(
    modified.layout.strokes.length > original.layout.strokes.length,
    `C: a terrain stroke was added to Wintertal (${original.layout.strokes.length} → ${modified.layout.strokes.length} strokes)`,
  )
  await shot('wintertal-modified')
  await saveAs('Wintertal modified')
  ok((await shelf()).includes('Wintertal modified'), 'C: Wintertal modified is on the shelf')
  const savedFile = await exported('wintertal-saved')
  ok(
    savedFile.file === 'Wintertal modified.json' && savedFile.name === 'Wintertal modified',
    `C: export names the file after the layout (${savedFile.file})`,
  )
  await page.goto(base)
  await ready()
  await economy()
  await openLayouts()
  await shot('gallery-with-wintertal')
  await dialog().locator('[data-choice=open]', { hasText: 'Wintertal modified' }).click()
  await closed()
  await page.waitForFunction(
    () => document.querySelector('#world')?.textContent === 'Wintertal modified',
    null,
    { timeout: 90000 },
  )
  const reopened = await exported('wintertal-reopened')
  // A reopened layout runs in Operate at once, so the train has moved on by the time it is exported.
  const still = (l) =>
    JSON.stringify({
      ...l,
      trains: l.trains.map((t) => ({ ...t, cursor: undefined, speed: undefined })),
    })
  ok(
    still(reopened.layout) === still(savedFile.layout),
    'C: after a reload the reopened Wintertal matches the saved file in everything but the moving train',
  )
  const stored = await page.evaluate(() => {
    const key = Object.keys(localStorage).find(
      (k) =>
        k.startsWith('trestle.layout.') && localStorage.getItem(k).includes('"Wintertal modified"'),
    )
    return JSON.parse(localStorage.getItem(key).split('\n').slice(1).join('\n'))
  })
  ok(
    JSON.stringify(stored.trains) === JSON.stringify(savedFile.layout.trains) &&
      stored.pieces.length === savedFile.pieces,
    'C: the stored record holds the trains exactly where they stood when saved',
  )

  // D. Drive the modified Wintertal in Follow and the driver's cab.
  const speed = () => page.locator('#speed').textContent().then(Number)
  await page.locator('[data-action=drive]').click()
  await page.waitForTimeout(800)
  await page.locator('body').press('1')
  for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowUp')
  await page.waitForTimeout(6000)
  const v1 = await speed()
  ok(
    v1 > 0,
    `D: the Wintertal train runs under throttle (${v1} km/h, throttle ${await page.locator('#setting').textContent()})`,
  )
  ok(
    (await page.locator('[data-action=cameras]').textContent()).includes('Follow'),
    'D: Follow view is selected',
  )
  await shot('wintertal-follow')
  await page.keyboard.press('2')
  await page.waitForTimeout(2500)
  ok(
    (await page.locator('[data-action=cameras]').textContent()).includes('cab'),
    'D: driver’s cab view is selected',
  )
  const v2 = await speed()
  await shot('wintertal-cab')
  await page.waitForTimeout(3000)
  ok(v2 > 0 && (await speed()) > 0, `D: still running in the cab (${v2} km/h)`)
  await page.keyboard.press('b')
  await page.waitForTimeout(500)
  ok(
    (await page.locator('[data-action=brake]').getAttribute('aria-pressed')) === 'true',
    'D: B applies the brake',
  )
} catch (e) {
  ok(false, `stopped: ${e.message.split('\n')[0]}`)
  await shot('failure').catch(() => {})
}
await context.close()

// E. Real touch input on a phone-sized viewport: taps through Playwright's touchscreen and
// one- and two-finger gestures through Chrome's touch input pipeline (CDP Input.dispatchTouchEvent).
const phone = await browser.newContext({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 3,
  hasTouch: true,
  isMobile: true,
})
page = await phone.newPage()
watch(page)
try {
  const cdp = await phone.newCDPSession(page)
  const touch = async (type, points) =>
    cdp.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    })
  const drag = async (from, to, fingers = [[0, 0]], steps = 12) => {
    const at = (t) =>
      fingers.map(([dx, dy], i) => {
        const [fx, fy] = Array.isArray(from[0]) ? from[i] : from
        const [tx, ty] = Array.isArray(to[0]) ? to[i] : to
        return [
          fx + (tx - fx) * t + (Array.isArray(from[0]) ? 0 : dx),
          fy + (ty - fy) * t + (Array.isArray(from[0]) ? 0 : dy),
        ]
      })
    await touch('touchStart', at(0))
    for (let i = 1; i <= steps; i++) {
      await touch('touchMove', at(i / steps))
      await page.waitForTimeout(16)
    }
    await touch('touchEnd', [])
  }
  const tapOn = async (selector) => {
    const box = await page.locator(selector).first().boundingBox()
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2)
  }
  await page.goto(base)
  await ready()
  await page.waitForTimeout(1500)
  await tapOn('[data-action=menu]')
  await page.locator('#popover [data-action=settings]').waitFor()
  await tapOn('#popover [data-action=settings]')
  await page.locator('#modal[open]').waitFor()
  await tapOn('[data-action=level-economy]')
  ok(
    (await page.locator('[data-action=level-economy]').getAttribute('aria-pressed')) === 'true',
    'E: a tap chooses Economy in Picture settings',
  )
  await page.waitForTimeout(400)
  await page.screenshot({ path: join(out, `touch-settings.png`) })
  await tapOn('#modal [data-action=close]')
  await closed()
  // Throttle: a one-finger drag along the lever.
  const lever = await page.locator('#power').boundingBox()
  const before = await page.locator('#setting').textContent()
  const thumbX = lever.x + (lever.width * Number.parseInt(before, 10)) / 100
  await drag(
    [thumbX, lever.y + lever.height / 2],
    [lever.x + lever.width * 0.8, lever.y + lever.height / 2],
  )
  await page.waitForTimeout(300)
  const after = await page.locator('#setting').textContent()
  ok(
    Number.parseInt(after, 10) > Number.parseInt(before, 10),
    `E: dragging the throttle with a finger raises it (${before} → ${after})`,
  )
  // One finger orbits the Follow camera; two fingers pinch the lens.
  await page.locator('body').evaluate(() => 0)
  const pick = () => page.screenshot({ clip: { x: 0, y: 200, width: 390, height: 300 } })
  const a = await pick()
  await drag([195, 420], [60, 380])
  await page.waitForTimeout(600)
  const b = await pick()
  ok(Buffer.compare(a, b) !== 0, 'E: a one-finger drag on the scene turns the camera')
  await page.screenshot({ path: join(out, `touch-orbit.png`) })
  await drag(
    [
      [170, 420],
      [220, 420],
    ],
    [
      [90, 420],
      [300, 420],
    ],
    [
      [0, 0],
      [0, 0],
    ],
  )
  await page.waitForTimeout(600)
  await page.screenshot({ path: join(out, `touch-pinch.png`) })
  ok(Buffer.compare(b, await pick()) !== 0, 'E: a two-finger pinch changes the lens')
  // Hide the controls, then tap the scene to bring them back.
  await tapOn('[data-action=menu]')
  await page.locator('#popover [data-action=hide]').waitFor()
  await tapOn('#popover [data-action=hide]')
  await page.waitForTimeout(500)
  const hidden = await page.evaluate(() => document.querySelector('#instruments').hidden)
  await page.screenshot({ path: join(out, `touch-hidden.png`) })
  await page.touchscreen.tap(195, 420)
  await page.waitForTimeout(700)
  const shown = await page.evaluate(() => !document.querySelector('#instruments').hidden)
  ok(hidden && shown, 'E: controls hide, and a tap on the scene restores them')
  await page.screenshot({ path: join(out, `touch-restored.png`) })
} catch (e) {
  ok(false, `stopped (touch): ${e.message.split('\n')[0]}`)
  await page.screenshot({ path: join(out, `touch-failure.png`) }).catch(() => {})
}
ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
await phone.close().catch(() => {})
writeFileSync(join(out, 'log.txt'), log.join('\n'))
await browser.close()
console.log(`Log, captures and exports in ${out}`)
