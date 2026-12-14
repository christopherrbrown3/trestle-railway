// Run from the checkout with Node 24+. This intentionally measures renderer swaps
// apart from the drive desk, user gestures, browser downloads and the editor tools.
import assert from 'node:assert/strict'
import { withRenderer } from './renderer.mjs'

const engine = process.argv[2] ?? 'webkit'
await withRenderer(engine, { width: 1270, height: 768 }, async (page, version) => {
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
    const { trainPoses, STOCK } = await import('/src/rail/index.ts')
    const beam = game.scene.children.find((item) => item.isSpotLight)
    const poses = trainPoses(game.graph, game.train)
    for (const sign of [-1, 1]) {
      game.train.direction = sign
      game.draw(0)
      const { vehicle, position, tangent } = sign === 1 ? poses[0] : poses.at(-1)
      const axis = beam.position.clone().copy(tangent)
      const along = beam.position.clone().sub(position).dot(axis) * sign
      const reach = beam.target.position.clone().sub(position).dot(axis) * sign
      if (along < STOCK[vehicle].length / 2 || along > STOCK[vehicle].length / 2 + 0.2 || reach < 20)
        throw new Error(`Headlight aimed into the train at ${vehicle}`)
    }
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
  console.log(engine, version, JSON.stringify(result))
  assert.ok(result.survived, 'the failed load must leave a pickable live table')
  assert.deepEqual(result.before, result.after)
  for (const edit of result.edits) assert.deepEqual(edit.resources, result.edits[0].resources)
  // The first winter swap warms additional shader variants.
  assert.deepEqual(result.cycles[1], result.cycles[2])
  assert.deepEqual(result.pending, [false, false, true])
  assert.equal(result.active, 'alpine')
  assert.deepEqual(result.final, result.cycles[2][2])
})
