// Run from the checkout with Node 24+. This intentionally measures renderer swaps
// apart from the drive desk, user gestures, browser downloads and the editor tools.
import assert from 'node:assert/strict'
import { chromium, webkit } from 'playwright'
import { createServer } from 'vite'

const engine = process.argv[2] ?? 'webkit'
if (!['webkit', 'chrome'].includes(engine)) throw Error('Choose webkit or chrome')
const vite = await createServer({
  server: { host: '127.0.0.1', port: 0, hmr: false },
  logLevel: 'error',
})
let browser
try {
  await vite.listen()
  browser = engine === 'webkit' ? await webkit.launch() : await chromium.launch({ channel: 'chrome' })
  const page = await browser.newPage({ viewport: { width: 1270, height: 768 } })
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.route('**/probe.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<link rel="icon" href="data:,"><body style="margin:0"><canvas style="width:100vw;height:100vh"></canvas></body>',
    }),
  )
  await page.goto(new URL('/probe.html', vite.resolvedUrls.local[0]).href)
  // The first attempted route swap should fail without replacing the live train.
  await page.route('**/stock/diesel.glb', (route) => route.fulfill({ status: 404 }), { times: 1 })
  const result = await page.evaluate(async () => {
    const { Film } = await import('/src/view/camera-film.ts')
    const { loadMaps } = await import('/src/view/materials.ts')
    const { initializeLayout, Railway } = await import('/src/view/railway.ts')
    const { lichtensee, emptyLayout } = await import('/src/world/lichtensee.ts')
    const { wintertal } = await import('/src/world/wintertal.ts')
    const film = new Film(document.querySelector('canvas'))
    const game = new Railway(film, await loadMaps(() => {}))
    const info = film.renderer.info
    const resources = () => [info.memory.geometries, info.memory.textures, info.programs.length]
    const alps = initializeLayout(lichtensee())
    await game.replace(alps, true)
    game.draw(0) // Warm the shadow pass and all visible shader variants.
    const before = resources()
    let rejected = false
    try {
      await game.replace(wintertal(), true)
    } catch {
      rejected = true
    }
    game.draw(0)
    const survived = rejected && game.layout === alps && !game.busy && Boolean(game.ground(635, 384))
    const after = resources()
    game.building = true
    game.rig.build(game.field)
    game.draw(1)
    const edits = []
    for (let i = 0; i < 8; i++) {
      const next = structuredClone(game.layout)
      const kind = i % 3 === 2 ? 'chalet' : 'pine'
      next.pieces.push({
        id: `added-${i}`,
        kind,
        scale: 1,
        yaw: 0.1,
        seed: i + 32,
        lift: 0,
        x: kind === 'chalet' ? 58 + i * 4 : 5 + i * 6,
        z: kind === 'chalet' ? -14 : 105,
      })
      const start = performance.now()
      await game.replace(next)
      edits.push({ kind, ms: Math.round(performance.now() - start), resources: resources() })
      await new Promise(requestAnimationFrame)
    }
    game.building = false
    const cycles = []
    for (let i = 0; i < 3; i++) {
      const snapshots = []
      for (const board of [wintertal(), emptyLayout(), structuredClone(alps)]) {
        await game.replace(board, true)
        game.draw(0)
        await new Promise(requestAnimationFrame)
        snapshots.push(resources())
      }
      cycles.push(snapshots)
    }
    const pending = await Promise.all([
      game.replace(structuredClone(alps)),
      game.replace(wintertal()),
      game.replace(structuredClone(alps)),
    ])
    const active = game.layout.land
    const final = resources()
    game.dispose()
    return { before, survived, after, edits, cycles, pending, active, final }
  })
  console.log(engine, browser.version(), JSON.stringify(result))
  assert.deepEqual(errors, [])
  assert.ok(result.survived, 'the failed load must leave a pickable live table')
  assert.deepEqual(result.before, result.after)
  for (const edit of result.edits) assert.deepEqual(edit.resources, result.edits[0].resources)
  // The first winter swap warms additional shader variants.
  assert.deepEqual(result.cycles[1], result.cycles[2])
  assert.deepEqual(result.pending, [false, false, true])
  assert.equal(result.active, 'alpine')
  assert.deepEqual(result.final, result.cycles[2][2])
} finally {
  await browser?.close()
  await vite.close()
}
