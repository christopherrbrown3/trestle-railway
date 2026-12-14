// Build a railway through the production interface on a blank board, then check the saved,
// exported and reopened result, damaged saves and rejected imports.
//
//   npm run build
//   npx vite preview --host 127.0.0.1 --port 4286 --strictPort
//   node scripts/check-construction.mjs [http://127.0.0.1:4286/]
//
// Runs installed Google Chrome headless with Metal ANGLE at 1366 × 850 in a clean profile.
// Production has no test hooks, so every check reads exported files, browser storage or the
// visible interface. Captures, exports and log.txt go to output/construct/.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'

const base = process.argv[2] ?? 'http://127.0.0.1:4286/'
const out = 'output/construct'
mkdirSync(`${out}/files`, { recursive: true })
const log = []
const note = (line) => {
  log.push(line)
  console.log(line)
}
const ok = (cond, msg) => {
  note(`${cond ? 'PASS' : 'FAIL'} ${msg}`)
  if (!cond) process.exitCode = 1
}

const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--use-angle=metal', '--ignore-gpu-blocklist'],
})
const context = await browser.newContext({
  viewport: { width: 1366, height: 850 },
  acceptDownloads: true,
})
const page = await context.newPage()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
note(`INFO ${new Date().toISOString()} Chrome ${browser.version()} headless, Metal ANGLE, ${base}`)
note(`INFO renderer ${await rendererName()}`)

const dialog = page.locator('#modal')
const shot = (name) => page.screenshot({ path: `${out}/${name}.png` })
const pause = (ms = 450) => page.waitForTimeout(ms)
const closed = () =>
  page.waitForFunction(() => !document.querySelector('#modal').open, null, { timeout: 60000 })
const idle = async () => {
  await page.waitForFunction(
    () => document.querySelector('#workshop')?.getAttribute('aria-busy') !== 'true',
    null,
    { timeout: 90000 },
  )
  await pause()
}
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
const press = async (action) => {
  await page.locator(`[data-action=${action}]`).first().click()
  await idle()
}
const notice = () => page.locator('#notice').textContent()
const chip = () => page.locator('#editor-chip').textContent()
const shelf = () =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith('trestle.layout.'))
      .sort(),
  )

async function rendererName() {
  const probe = await browser.newPage()
  const name = await probe.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')
    const info = gl?.getExtension('WEBGL_debug_renderer_info')
    return info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown'
  })
  await probe.close()
  if (/swiftshader|llvmpipe|software/i.test(name)) throw Error(`Software renderer: ${name}`)
  return name
}

/** A mouse drag in small steps, reading the live label just before release. */
async function drag(from, to, steps = 14) {
  await page.mouse.move(...from)
  await page.mouse.down()
  for (let i = 1; i <= steps; i++)
    await page.mouse.move(
      from[0] + ((to[0] - from[0]) * i) / steps,
      from[1] + ((to[1] - from[1]) * i) / steps,
    )
  await pause(250)
  const label = (await chip()) ?? ''
  await page.mouse.up()
  await idle()
  return label
}
async function tap(at) {
  await page.mouse.click(...at)
  await idle()
}

let exports = 0
async function openLayouts() {
  await page.locator('[data-action=layouts]').click()
  await dialog.locator('[data-collection=browse]').waitFor()
  await pause()
}
/** Export the open layout through the gallery and parse the file the browser saved. */
async function exported(tag) {
  await openLayouts()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    dialog.locator('[data-choice=export]').click(),
  ])
  const path = `${out}/files/${String(++exports).padStart(2, '0')}-${tag}.json`
  await download.saveAs(path)
  await page.keyboard.press('Escape')
  await closed()
  return JSON.parse(readFileSync(path, 'utf8'))
}
const degree = (layout, id) =>
  layout.network.tracks.reduce((n, t) => n + (t.a === id) + (t.b === id), 0)
const nodeOf = (layout, id) => layout.network.nodes.find((n) => n.id === id)
const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
const newTracks = (before, after) => {
  const old = new Set(before.network.tracks.map((t) => t.id))
  return after.network.tracks.filter((t) => !old.has(t.id))
}
const sameWork = (a, b) =>
  JSON.stringify({ n: a.network, s: a.strokes, p: a.pieces }) ===
  JSON.stringify({ n: b.network, s: b.strokes, p: b.pieces })

/** Choose a file for the hidden import input, as the file picker would. */
async function importFile(name, contents) {
  const path = `${out}/files/${name}`
  writeFileSync(path, contents)
  await openLayouts()
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    dialog.locator('[data-choice=import]').click(),
  ])
  await chooser.setFiles(path)
  await pause(1200)
}

// Screen positions on the 1366 × 850 build view of the blank board (about 0.34 m per pixel).
const S = {
  straight: [
    [300, 330],
    [520, 330],
  ],
  curveEnd: [640, 250],
  gradeEnd: [820, 250],
  bridgeEnd: [1000, 250],
  valley: [
    [905, 215],
    [905, 290],
  ],
  hill: [
    [930, 430],
    [1030, 430],
  ],
  tunnel: [
    [885, 430],
    [1075, 430],
  ],
  branch: [
    [420, 330],
    [490, 455],
  ],
  diamond: [
    [330, 235],
    [385, 430],
  ],
  clash: [
    [460, 240],
    [460, 420],
  ],
  overpass: [
    [580, 160],
    [580, 440],
  ],
}

try {
  await page.goto(base)
  await ready()
  // Economy keeps a headless run quick; the photographs switch to Fine.
  await page.locator('[data-action=menu]').click()
  await page.locator('#popover [data-action=settings]').click()
  await dialog.locator('[data-action=level-economy]').click()
  await page.keyboard.press('Escape')
  await closed()

  // 1. A blank board opens in Build with the track tool.
  await openLayouts()
  await dialog.locator('[data-choice=blank]').click()
  await closed()
  await idle()
  ok(
    (await page.locator('[data-action=ed-tool-track]').getAttribute('aria-pressed')) === 'true',
    '1: the blank board opens in Build with the track tool',
  )
  let layout = await exported('blank')
  ok(layout.network.tracks.length === 0, '1: the blank board has no track')

  // 2. Shape the ground first: a hill for the tunnel and a hollow for the bridge.
  await press('ed-tool-terrain')
  await press('ed-brush-raise')
  await press('ed-size-large')
  for (let i = 0; i < 9; i++) await drag(...S.hill, 6)
  await press('ed-brush-lower')
  await press('ed-size-medium')
  for (let i = 0; i < 5; i++) await drag(...S.valley, 6)
  // The Flatten brush labels the ground height under the pointer.
  await press('ed-brush-flatten')
  const height = async ([x, y]) => {
    await page.mouse.move(x, y)
    await page.mouse.move(x + 1, y)
    await pause(350)
    return Number.parseFloat((await chip()).replace(/^\D+/, ''))
  }
  const ground = {
    plain: await height([400, 640]),
    hill: await height([980, 430]),
    hollow: await height([905, 250]),
  }
  let prev = layout
  layout = await exported('terrain')
  ok(
    layout.strokes.length > 0 &&
      layout.network.tracks.length === 0 &&
      ground.hill > ground.plain + 5 &&
      ground.hollow < ground.plain - 1,
    `2: the hill and hollow were sculpted (${layout.strokes.length} dabs; ground ${ground.plain} m, hill ${ground.hill} m, hollow ${ground.hollow} m)`,
  )

  // 3. A straight on the half-metre grid.
  await press('ed-tool-track')
  let label = await drag(...S.straight)
  prev = layout
  layout = await exported('straight')
  const [straight] = newTracks(prev, layout)
  const ends = straight && [nodeOf(layout, straight.a), nodeOf(layout, straight.b)]
  ok(
    straight?.structure === 'ground' && !straight.c1 && layout.network.nodes.length === 2,
    `3: dragged a straight (${label})`,
  )
  ok(
    ends?.every((n) => n.x % 0.5 === 0 && n.z % 0.5 === 0),
    `3: both ends snapped to the half-metre grid (${ends?.map((n) => `${n.x},${n.z}`).join(' → ')})`,
  )

  // 4. A curve chained by tapping the end joint, then the far end.
  await press('ed-shape-curve')
  // Five pixels off the joint still lands on it.
  await tap([S.straight[1][0] + 5, S.straight[1][1] - 4])
  await tap(S.curveEnd)
  prev = layout
  layout = await exported('curve')
  const [curve] = newTracks(prev, layout)
  ok(
    curve?.c1 && curve.c2 && curve.a === straight.b,
    `4: a curve joined the straight's end joint ${straight.b} (${curve?.a})`,
  )
  ok(degree(layout, straight.b) === 2, '4: the joint links exactly two tracks, no stray node')

  // 5. A climbing straight: three metres up from the curve's end.
  await press('ed-sel-close')
  await press('ed-shape-straight')
  for (let i = 0; i < 3; i++) await press('ed-level-up')
  label = await drag(S.curveEnd, S.gradeEnd)
  prev = layout
  layout = await exported('grade')
  const [grade] = newTracks(prev, layout)
  const [g0, g1] = grade ? [nodeOf(layout, grade.a), nodeOf(layout, grade.b)] : []
  const rise = g1 && g1.y - g0.y
  ok(
    grade?.a === curve.b && rise > 2 && rise < 4.5,
    `5: a graded straight rises ${rise?.toFixed(2)} m over ${g1 && flat(g0, g1).toFixed(1)} m (${label})`,
  )

  // 6. A bridge across the hollow, level from the top of the grade.
  await press('ed-structure-bridge')
  label = await drag(S.gradeEnd, S.bridgeEnd)
  prev = layout
  layout = await exported('bridge')
  const [bridge] = newTracks(prev, layout)
  const b1 = bridge && nodeOf(layout, bridge.b)
  ok(
    bridge?.structure === 'bridge' && bridge.a === grade.b && Math.abs(b1.y - g1.y) < 0.01,
    `6: a level bridge continues from the grade (${label})`,
  )

  // 7. A tunnel through the hill, on the ground at the near portal.
  for (let i = 0; i < 3; i++) await press('ed-level-down')
  await press('ed-structure-tunnel')
  label = await drag(...S.tunnel)
  prev = layout
  layout = await exported('tunnel')
  const [tunnel] = newTracks(prev, layout)
  ok(tunnel?.structure === 'tunnel', `7: a tunnel was laid through the hill (${label})`)

  // 8. A junction: drag from the middle of the straight.
  await press('ed-structure-ground')
  label = await drag(...S.branch)
  prev = layout
  layout = await exported('junction')
  const junction = layout.network.nodes.find(
    (n) => degree(layout, n.id) === 3 && !prev.network.nodes.some((p) => p.id === n.id),
  )
  ok(
    junction && layout.network.switches[junction.id],
    `8: a junction split the straight and set its points (${label})`,
  )

  // 9. A level crossing: a line across the straight makes a diamond.
  label = await drag(...S.diamond)
  prev = layout
  layout = await exported('diamond')
  const diamond = layout.network.nodes.find((n) => degree(layout, n.id) === 4)
  ok(diamond, `9: crossing the straight made a four-way diamond (${label})`)

  // 10. Mismatched heights are refused with the reason in the label, and nothing changes.
  await press('ed-level-up')
  await press('ed-level-up')
  label = await drag(...S.clash)
  prev = layout
  layout = await exported('refused')
  ok(
    /Match the rail heights|headroom/.test(label) && sameWork(prev, layout),
    `10: a crossing 2 m above the line is refused (${label.replace(/\n/g, ' / ')})`,
  )

  // 11. An overpass: a bridge 7 m up crosses the curve without joining it.
  for (let i = 0; i < 5; i++) await press('ed-level-up')
  await press('ed-structure-bridge')
  label = await drag(...S.overpass)
  prev = layout
  layout = await exported('overpass')
  const [over] = newTracks(prev, layout)
  ok(
    over?.structure === 'bridge' &&
      layout.network.tracks.length === prev.network.tracks.length + 1 &&
      layout.network.tracks.some((t) => t.id === curve.id),
    `11: a 7 m overpass crosses the curve without a joint (${label})`,
  )
  for (let i = 0; i < 7; i++) await press('ed-level-down')
  await press('ed-structure-ground')

  // 12. Change the junction route from the Select tool.
  await press('ed-tool-select')
  await tap(S.branch[0])
  const head = await page.locator('.ed-tray').textContent()
  const before = layout.network.switches[junction?.id]
  await press('ed-route')
  prev = layout
  layout = await exported('route')
  ok(
    /Junction/.test(head) && layout.network.switches[junction?.id] !== before,
    `12: Change route switched the points (${before} → ${layout.network.switches[junction?.id]})`,
  )
  await page.keyboard.press('Escape')
  const built = layout

  // 13. Photographs of the bridge and the tunnel, in Fine.
  await page.locator('[data-action=menu]').click()
  await page.locator('#popover [data-action=settings]').click()
  await dialog.locator('[data-action=level-fine]').click()
  await page.keyboard.press('Escape')
  await closed()
  await shot('built-plan')
  for (const [name, at] of [
    ['bridge', [910, 250]],
    ['tunnel', [980, 430]],
  ]) {
    // Run and Build again to frame the whole board before picking the span.
    await press('ed-done')
    await press('build')
    await press('ed-tool-select')
    await tap(at)
    const kind = (await page.locator('.ed-tray').textContent()).replace(/\s+/g, ' ')
    ok(kind.includes(`· ${name}`), `13: tapping the placed ${name} selects it (${kind.slice(0, 40)})`)
    await page.keyboard.press('f')
    await pause(900)
    await press('ed-view-tilt')
    await page.keyboard.press(',')
    await pause(1800)
    await shot(`${name}-selected`)
    await page.keyboard.press('h')
    await pause(1200)
    await shot(`${name}-clean`)
    await page.keyboard.press('h')
    await page.keyboard.press('Escape')
  }
  await press('ed-done')
  await press('build')

  // 14. Undo everything, then redo everything.
  let undos = 0
  while (await page.locator('[data-action=ed-undo]').isEnabled()) {
    await page.keyboard.press('ControlOrMeta+z')
    await idle()
    if (++undos > 40) break
  }
  layout = await exported('undone')
  ok(
    layout.network.tracks.length === 0 && layout.strokes.length === 0,
    `14: ${undos} undos return to the blank board`,
  )
  let redos = 0
  while (await page.locator('[data-action=ed-redo]').isEnabled()) {
    await page.keyboard.press('ControlOrMeta+Shift+z')
    await idle()
    if (++redos > 40) break
  }
  layout = await exported('redone')
  ok(redos === undos && sameWork(built, layout), `14: ${redos} redos rebuild it exactly`)

  // 15. Save, reload and reopen.
  await page.locator('[data-action=menu]').click()
  await page.locator('#popover [data-action=save]').click()
  await page.fill('#modal input[name=name]', 'Construction check')
  await page.keyboard.press('Enter')
  await closed()
  await page.goto(base)
  await ready()
  await openLayouts()
  await dialog.locator('[data-choice=open]', { hasText: 'Construction check' }).click()
  await closed()
  await page.waitForFunction(
    () => document.querySelector('#world')?.textContent === 'Construction check',
    null,
    { timeout: 90000 },
  )
  layout = await exported('reopened')
  const reopened = `${out}/files/${String(exports).padStart(2, '0')}-reopened.json`
  ok(sameWork(built, layout), '15: the reopened layout matches what was built, exactly')
  await shot('reopened')

  // 16. Trains set down on the reopened layout: one runs over the diamond, then one waits on the
  // bridge and one in the tunnel, seen from Follow and from the cab.
  const trains = []
  const setDown = async (at) => {
    await press('build')
    await press('ed-tool-trains')
    await tap(at)
    await press('ed-done')
    await pause(1500)
    trains.push((await exported(`trains-${trains.length + 1}`)).trains.length)
  }
  await setDown([470, 330])
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('ArrowUp')
  await pause(3200)
  const speed = Number(await page.locator('#speed').textContent())
  await shot('reopened-running')
  ok(speed > 0, `16: a train set down on the reopened straight runs (${speed} km/h)`)
  await page.keyboard.press('b')
  await setDown([910, 250])
  await page.keyboard.press('1')
  await pause(3200)
  await shot('train-on-bridge')
  await setDown([980, 430])
  await page.keyboard.press('2')
  await pause(3200)
  await shot('cab-in-tunnel')
  ok(
    JSON.stringify(trains) === '[1,2,3]',
    `16: three trains were set down by tapping the straight, the bridge and the tunnel (${trains})`,
  )

  // 17. Damaged saves stay visible, explain themselves in plain words and can be removed.
  // The interface cannot damage a save, so these are written into browser storage directly.
  const saved = await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('trestle.layout.'))
    const id = key.slice('trestle.layout.'.length)
    return { record: localStorage.getItem(key), photo: localStorage.getItem(`trestle.preview.${id}`) }
  })
  const savedHead = JSON.parse(saved.record.slice(0, saved.record.indexOf('\n')))
  const savedBody = saved.record.slice(saved.record.indexOf('\n') + 1)
  ok(
    savedHead.size === savedBody.length,
    `17: a new save records its size (${savedHead.size} characters)`,
  )
  await page.evaluate(
    ({ head, body, photo }) => {
      const put = (id, name, text, extra = {}) =>
        localStorage.setItem(
          `trestle.layout.${id}`,
          `${JSON.stringify({ ...head, id, name, ...extra })}\n${text}`,
        )
      localStorage.setItem('trestle.layout.garbled', '{not a header')
      put('truncated', 'Half-written layout', body.slice(0, body.length >> 1))
      // Saved by an earlier version, before records carried their size.
      put('older', 'Older half-written', body.slice(0, body.length >> 1), { size: undefined })
      // The right length and valid JSON, but not a railway this version accepts.
      const moon = body.replace('"land":"plain"', '"land":"moon!"')
      put('edited', 'Edited elsewhere', moon)
      localStorage.setItem('trestle.preview.edited', photo)
    },
    { head: savedHead, body: savedBody, photo: saved.photo },
  )
  await page.goto(base)
  await ready()
  ok(errors.length === 0, '17: the app starts normally with four damaged saves present')
  await openLayouts()
  await pause(1200)
  const card = (name) => dialog.locator('.layout-card', { hasText: name })
  const unopenable = async (name) =>
    (await card(name).locator('.frame').isDisabled()) &&
    /Cannot be opened/.test(await card(name).textContent()) &&
    (await card(name).locator('[data-choice=remove]').isEnabled())
  for (const name of ['Damaged layout', 'Half-written layout', 'Older half-written'])
    ok(await unopenable(name), `17: "${name}" shows Cannot be opened and keeps its Remove button`)
  ok(
    !(await card('Edited elsewhere').locator('.frame').isDisabled()),
    '17: a save that only fails full validation still looks openable before trying',
  )
  await shot('damaged-gallery')
  const world = await page.locator('#world').textContent()
  await card('Edited elsewhere').locator('.frame').click()
  await pause(1500)
  const why = await dialog.locator('.error').textContent()
  ok(
    /^"Edited elsewhere" is damaged and cannot be opened\. .*You can remove it\.$/.test(why) &&
      !/JSON|position|layout\.|header/.test(why) &&
      (await page.locator('#world').textContent()) === world &&
      (await unopenable('Edited elsewhere')),
    `17: opening it explains in plain words, keeps the open layout and marks the card (${why})`,
  )
  await shot('damaged-open')
  const stored = await shelf()
  ok(stored.length === 5, `17: nothing was removed without asking (${stored.length} records)`)
  for (const name of [
    'Damaged layout',
    'Half-written layout',
    'Older half-written',
    'Edited elsewhere',
  ]) {
    await dialog.locator(`[data-choice=remove][aria-label="Remove ${name}"]`).click()
    ok(
      (await dialog.locator('[data-choice=export]').count()) === 0,
      `17: removing "${name}" asks first and offers no export of the damaged copy`,
    )
    await dialog.locator('[data-choice=remove].danger').click()
    await pause(800)
  }
  const keys = await shelf()
  ok(
    keys.length === 1 && !keys.some((k) => /garbled|truncated|older|edited/.test(k)),
    `17: the damaged saves were removed and the good one kept (${keys})`,
  )
  await page.keyboard.press('Escape')
  await closed()

  // 18. Bad imports are refused with a reason and leave everything as it was.
  const good = readFileSync(reopened, 'utf8')
  const dangling = JSON.parse(good)
  dangling.network.tracks[0].b = 'joint-missing'
  const cases = [
    ['not-json.json', 'This is not a layout.'],
    ['empty-object.json', '{}'],
    ['dangling-track.json', JSON.stringify(dangling)],
    ['far-too-large.json', `{"name":"${'x'.repeat(17 * 1024 * 1024)}"}`],
  ]
  for (const [name, text] of cases) {
    await importFile(name, text)
    const shown = await dialog.locator('.error').textContent()
    const visible = await dialog.locator('.error').isVisible()
    ok(
      visible &&
        shown.includes(name) &&
        (await page.locator('#world').textContent()) === world &&
        (await shelf()).length === 1,
      `18: ${name} is refused and nothing changes (${shown})`,
    )
    if (name === 'dangling-track.json') await shot('import-refused')
    await page.keyboard.press('Escape')
    await closed()
  }
  await importFile('valid.json', good.replace('"Construction check"', '"Imported check"'))
  await closed().catch(() => {})
  await page.waitForFunction(
    () => document.querySelector('#world')?.textContent === 'Imported check',
    null,
    { timeout: 60000 },
  )
  ok(
    (await shelf()).length === 1 && /Imported/.test(await notice()),
    `18: a valid file imports without saving until asked (${await notice()})`,
  )
  ok(errors.length === 0, `no page errors (${errors.join(' | ')})`)
} catch (err) {
  ok(false, `stopped: ${err.stack ?? err}`)
  await shot('stopped').catch(() => {})
} finally {
  writeFileSync(`${out}/log.txt`, `${log.join('\n')}\n`)
  await browser.close()
}
