import { NodeIO } from '@gltf-transform/core'
import {
  EXTMeshoptCompression,
  KHRMeshQuantization,
  KHRTextureBasisu,
} from '@gltf-transform/extensions'
import { MeshoptDecoder } from 'meshoptimizer'
import type { Object3D } from 'three'
import { starterTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// Until T13 gives the stock loader packed-file support, serve B5's actual
// loaded hopper rig and middle geometry unpacked in memory, without its map.
// The tipple goes through the village's normal fetch and decoder.
async function hopperFixture() {
  await MeshoptDecoder.ready
  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder })
  const doc = await io.read('public/stock/hopper.glb')
  const root = doc.getRoot()
  for (const n of root.listNodes()) if (n.getName().endsWith('_Far')) n.dispose()
  for (const t of root.listTextures()) t.dispose()
  for (const e of root.listExtensionsUsed())
    if (e.extensionName !== 'KHR_mesh_quantization') e.dispose()
  return Buffer.from(await io.writeBinary(doc))
}

test('place a canopied depot and run a loaded coal hopper through the loading road', async ({
  page,
  errors,
}) => {
  test.setTimeout(180000)
  const board: Layout = {
    ...emptyLayout('Mine branch'),
    version: 2,
    land: 'appalachian',
    gauge: 'standard',
  }
  for (const [id, z] of [
    ['main', -2],
    ['siding', 14],
  ] as const) {
    for (const sign of [-1, 1])
      board.network.nodes.push({ id: `${id}${sign}`, x: sign * 136, y: 5.51, z })
    board.network.tracks.push({ id, a: `${id}-1`, b: `${id}1`, structure: 'ground' })
  }
  board.trains.push(
    starterTrain(board, { track: 'siding', s: 126, dir: 1 }, { vehicles: ['diesel', 'hopper'] }),
  )
  const body = await hopperFixture()
  await page.route('**/stock/hopper.glb', (route) =>
    route.fulfill({ contentType: 'model/gltf-binary', body }),
  )
  const layout = () => page.evaluate(() => window.trestle.game.layout as unknown as Layout)
  let requests = 0
  page.on('request', (r) => {
    if (r.url().endsWith('/village/tipple.glb')) requests++
  })
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'branch.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90000 })
  await expect.poll(async () => (await layout()).name).toBe(board.name)
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await frames(page, 8)
  const place = async (kind: string, x: number, z: number, count: number) => {
    await page.locator(`[data-action=ed-kind-${kind}]`).click()
    const point = await page.evaluate(
      ([x, z]) => {
        const { game } = window.trestle
        return game.project(new game.camera.position.constructor(x, 5, z))
      },
      [x, z],
    )
    await page.mouse.click(point.x, point.y)
    await expect.poll(async () => (await layout()).pieces.length, { timeout: 45000 }).toBe(count)
    await expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
  }
  expect(requests).toBe(0)
  await place('depot', -16, -16, 1)
  await place('tipple', 17, 17, 2)
  const [station, mill] = (await layout()).pieces
  expect(station.z + 8.9).toBeCloseTo(-2 - 1.75)
  expect(mill.z).toBeCloseTo(14)
  expect(mill.lift).toBeCloseTo(0.51)
  await page.getByRole('button', { name: 'Run trains' }).click()
  const crossing = await page.evaluate((x) => {
    const game = window.trestle.game as unknown as {
      scene: Object3D
      layout: Layout
      draw: (dt: number) => void
      paused: boolean
    }
    const load = game.scene.getObjectByName('Load_Coal_Mid')
    if (!load) throw Error('missing hopper load')
    const body = game.scene.getObjectByName('Body_Enamel_Mid')
    if (!body) throw Error('missing hopper')
    const position = () => load.getWorldPosition(body.position.clone())
    const start = position().x
    const train = game.layout.trains[0]
    train.speed = 10
    train.throttle = 0.7
    game.paused = false
    let nearest = Infinity
    for (let i = 0; i < 80; i++) {
      game.draw(0.1)
      const p = position()
      nearest = Math.min(nearest, Math.hypot(p.x - x, p.z - 14))
      if (p.x > x + 16) break
    }
    game.paused = true
    return { start, nearest, end: position().x, road: train.cursor.track }
  }, mill.x)
  expect(crossing.road).toBe('siding')
  expect(crossing.start).toBeLessThan(mill.x - 15)
  expect(crossing.nearest).toBeLessThan(0.65)
  expect(crossing.end).toBeGreaterThan(mill.x + 15)
  expect(errors).toEqual([])
})
