import type { Page } from '@playwright/test'
import type { InstancedMesh, MeshStandardMaterial, Object3D, PerspectiveCamera } from 'three'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Kind, Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// K4's water tank, signal, crossing sign and mail cart come packed from Blender. Both of their
// files go through the app's own decoders, shaders and level choice here.

type Sized = { width: number }
type Copy = { name: string; count: number; width: number; compressed: boolean }
/** Every trackside mesh the last picture drew. */
const drawn = (page: Page) =>
  page.evaluate(() => {
    const { scene } = window.trestle.game as unknown as { scene: Object3D }
    const list = (scene.getObjectByName('Trackside')?.children ?? []) as InstancedMesh[]
    return list
      .filter((m) => m.visible)
      .map((m): Copy => {
        const sheet = (m.material as MeshStandardMaterial).map as unknown as {
          isCompressedTexture?: boolean
          image: Sized
        }
        return {
          name: m.name,
          count: m.count,
          width: sheet.image.width,
          compressed: sheet.isCompressedTexture === true,
        }
      })
  })

const pieces = (page: Page) =>
  page.evaluate(() => (window.trestle.game.layout as unknown as Layout).pieces)

/** Count downloads of the two files, and keep what the browser complains about. */
function listen(page: Page) {
  const requests: Record<string, number> = { trackside: 0, 'trackside-detail': 0 }
  const complaints: string[] = []
  page.on('request', (request) => {
    const file = /\/village\/(trackside(?:-detail)?)\.glb$/.exec(request.url())?.[1]
    if (file) requests[file]++
  })
  page.on('console', (message) => {
    const text = message.text()
    if (/trackside|shader|program|texture/i.test(text) && message.type() !== 'log')
      complaints.push(text)
  })
  return { requests, complaints }
}

/** Bring in an Appalachian standard-gauge board with a straight line along z = 0. */
async function open(page: Page, scenery: Layout['pieces']) {
  const board: Layout = { ...emptyLayout('Water stop', 'standard'), land: 'appalachian' }
  for (const sign of [-1, 1])
    board.network.nodes.push({ id: `end${sign}`, x: sign * 136, y: 5.51, z: 0 })
  board.network.tracks.push({ id: 'main', a: 'end-1', b: 'end1', structure: 'ground' })
  board.pieces.push(...scenery)
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'water-stop.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect
    .poll(async () => (await pieces(page)).map((p) => p.kind))
    .toEqual(scenery.map((p) => p.kind))
}

const spot = (page: Page, x: number, z: number) =>
  page.evaluate(
    ([x, z]) => {
      const { game } = window.trestle
      return game.project(new game.camera.position.constructor(x, 5, z))
    },
    [x, z],
  )

test('place a water tank, signal, crossing sign and mail cart beside an Appalachian line', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const { requests, complaints } = listen(page)
  // The depot's platform edge stands 1.75 m from the centre line. The cart will stand on it.
  const depot = { id: 'depot', kind: 'depot', x: -24, z: -10.65, yaw: 0, scale: 1, seed: 1 } as const
  await open(page, [{ ...depot, lift: 0.91 }])
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  // The view glides into Build. Click only once a point holds its place on the screen.
  let last = Number.NaN
  await expect
    .poll(
      async () => {
        await frames(page, 1)
        const { x } = await spot(page, 26, -6)
        const moved = Math.abs(x - last)
        last = x
        return moved
      },
      { timeout: 45_000 },
    )
    .toBeLessThan(0.02)
  expect(requests, 'a board without these pieces downloads nothing').toEqual({
    trackside: 0,
    'trackside-detail': 0,
  })

  const sites: [Kind, number, number][] = [
    ['tank', 12, 9],
    ['signal', -4, 5],
    ['crossbuck', 26, -6],
    ['mailcart', -24, -4.6],
  ]
  for (const [i, [kind, x, z]] of sites.entries()) {
    await page.locator(`[data-action=ed-kind-${kind}]`).click()
    const point = await spot(page, x, z)
    await page.mouse.click(point.x, point.y)
    await expect
      .poll(async () => (await pieces(page)).map((p) => p.kind), { timeout: 45_000 })
      .toEqual(['depot', ...sites.slice(0, i + 1).map(([kind]) => kind)])
    await expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
  }
  const [, ...placed] = await pieces(page)
  for (const [i, piece] of placed.entries()) {
    expect(Math.abs(piece.x - sites[i][1]), piece.kind).toBeLessThan(0.51)
    expect(Math.abs(piece.z - sites[i][2]), piece.kind).toBeLessThan(0.51)
  }
  // The tank turns its spout, and the signal its ladder, towards the line behind them.
  const [tank, signal, , cart] = placed
  for (const piece of [tank, signal]) expect(Math.abs(piece.yaw)).toBeCloseTo(Math.PI, 2)
  expect(tank.lift).toBe(0)
  expect(cart.lift, 'the cart stands on the platform').toBeCloseTo(0.91)

  // One copy of each, from one download, across four edits of the table. Never the close one:
  // these browser tests open at Economy.
  await frames(page, 2)
  const far = await drawn(page)
  expect(far.map((m) => m.name.replace(/_(middle|far)$/, '')).sort()).toEqual([
    'Crossbuck_Satin',
    'Mailcart_Satin',
    'Signal_Satin',
    'Tank_Satin',
  ])
  for (const copy of far) expect(copy).toMatchObject({ count: 1, width: 1024, compressed: true })
  expect(requests).toEqual({ trackside: 1, 'trackside-detail': 0 })
  expect(complaints).toEqual([])
  expect(errors).toEqual([])
})

test('a camera beside the water tank gets its close detail at Fine, once', async ({
  page,
  errors,
}) => {
  test.setTimeout(180_000)
  const { requests, complaints } = listen(page)
  const tank = { id: 'tank', kind: 'tank', x: 12, z: 9, yaw: Math.PI, scale: 1, seed: 1 } as const
  await open(page, [{ ...tank, lift: 0 }])
  await frames(page, 2)
  expect(requests).toEqual({ trackside: 1, 'trackside-detail': 0 })
  // From here on the app draws its pictures from beside the tub, 7 m away.
  await page.evaluate(({ x, z }) => {
    type Draw = (scene: Object3D, camera: PerspectiveCamera, focus: number, stop: number) => void
    const game = window.trestle.game as unknown as {
      setQuality(quality: string): void
      camera: PerspectiveCamera
      film: { draw: Draw }
    }
    game.setQuality('fine')
    const camera = game.camera.clone()
    camera.fov = 40
    camera.position.set(x - 6, 12, z + 4)
    camera.lookAt(x, 11, z)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    const draw = game.film.draw
    game.film.draw = (scene, _camera, _focus, stop) => draw(scene, camera, 7, stop)
  }, tank)
  await expect
    .poll(() => drawn(page), { timeout: 120_000 })
    .toEqual([{ name: 'Tank_Satin_full', count: 1, width: 2048, compressed: true }])
  expect(requests).toEqual({ trackside: 1, 'trackside-detail': 1 })
  expect(complaints).toEqual([])
  expect(errors).toEqual([])
})
