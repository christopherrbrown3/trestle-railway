import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import type { Page } from '@playwright/test'
import { MeshoptDecoder } from 'meshoptimizer'
import type { Object3D } from 'three'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { placeTrain } from '../src/editor/trains.ts'
import { encodeLayout } from '../src/library/index.ts'
import type { Point, Vehicle } from '../src/rail/types.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// Running gear follows the layout's gauge on every vehicle (plan 2.5), and the Northern's
// rods follow its drivers (2.4), in the real app: a Swiss train on a standard-gauge board,
// and the Northern with its tender on Lichtensee.

test.setTimeout(240_000)

// The expansion's stock ships packed with meshopt geometry and KTX2 maps, and the app gains
// their decoders in T13. Until then the browser receives each packed file decoded here, with
// the same geometry, nodes and materials and without its maps.
const io = MeshoptDecoder.ready.then(() =>
  new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ 'meshopt.decoder': MeshoptDecoder }),
)
const decoded = new Map<string, Promise<Buffer>>()
async function unpack(bytes: Buffer) {
  const reader = await io
  const document = await reader.readBinary(new Uint8Array(bytes))
  const root = document.getRoot()
  for (const extension of root.listExtensionsUsed())
    if (['EXT_meshopt_compression', 'KHR_texture_basisu'].includes(extension.extensionName))
      extension.dispose()
  for (const texture of root.listTextures()) texture.dispose()
  return Buffer.from(await reader.writeBinary(document))
}
async function servePacked(page: Page) {
  await page.route('**/stock/*.glb', async (route) => {
    const url = route.request().url()
    const response = await route.fetch()
    const bytes = await response.body()
    if (!bytes.includes('EXT_meshopt_compression')) return route.fulfill({ response })
    if (!decoded.has(url)) decoded.set(url, unpack(bytes))
    return route.fulfill({ response, body: await (decoded.get(url) as Promise<Buffer>) })
  })
}

/** Shader compile and link failures, which three reports on the console. */
function shaderErrors(page: Page) {
  const found: string[] = []
  page.on('console', (message) => {
    if (message.type() === 'error' && /shader|program/i.test(message.text()))
      found.push(message.text())
  })
  return found
}

async function importBoard(page: Page, layout: Layout) {
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: `${layout.name}.json`,
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(layout)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })
  await expect(page.locator('#world')).toHaveText(layout.name)
}

type Car = {
  kind: Vehicle
  root: Object3D
  warp: { scale: number; shift: number; half: number }
}
type Probe = {
  table: { fleet: { cars: Car[] }[] }
  graph: { nearest(point: Point): { distance: number } | undefined }
}

/** What the first train's cars show: their warp, wheel turn and running gear on the rails. */
function gear(page: Page) {
  return page.evaluate(() => {
    const game = window.trestle.game as unknown as Probe
    return game.table.fleet[0].cars.map((car) => {
      car.root.updateMatrixWorld(true)
      const find = (name: string) => car.root.getObjectByName(name)
      const offRail = (name: string) => {
        const item = find(name)
        if (!item) return undefined
        const at = item.getWorldPosition(item.position.clone())
        return game.graph.nearest(at)?.distance
      }
      const wheel = find('FrontAxleA') ?? find('Driver1')
      const result = {
        kind: car.kind,
        warp: car.warp,
        turn: wheel?.rotation.z ?? Number.NaN,
        trucks: ['FrontBogie', 'RearBogie', 'PilotTruck', 'TrailingTruck'].flatMap((name) => {
          const distance = offRail(name)
          return distance === undefined ? [] : [distance]
        }),
        sideRod: Number.NaN,
        crosshead: Number.NaN,
        rodZ: Number.NaN,
      }
      const main = find('Driver2')
      const crank = find('CrankR')
      const rod = find('SideRodR')
      if (main && crank && rod) {
        let gap = 0
        for (const name of ['Driver1', 'Driver2', 'Driver3', 'Driver4']) {
          const driver = find(name) as Object3D
          const pin = driver.localToWorld(crank.position.clone())
          const bearing = rod.localToWorld(
            crank.position.clone().set(driver.position.x - main.position.x, 0, 0),
          )
          gap = Math.max(gap, pin.distanceTo(bearing))
        }
        result.sideRod = gap
        result.crosshead = (find('CrossheadR') as Object3D).position.x
        result.rodZ = rod.position.z
      }
      return result
    })
  })
}

test('a Swiss train runs on a standard-gauge board with its running gear spread to the rails', async ({
  page,
  errors,
}) => {
  const shaders = shaderErrors(page)
  const board: Layout = { ...emptyLayout('Swiss on standard'), version: 2, gauge: 'standard' }
  const loop = addRailTemplate(board, 'oval')
  const train = placeTrain(board, loop.spawn, { vehicles: ['electric', 'coach', 'boxcar'] })
  Object.assign(train, { speed: 6, throttle: 0.4 })
  await importBoard(page, board)
  await frames(page, 4)
  const first = await gear(page)
  expect(first.map((car) => car.kind)).toEqual(['electric', 'coach', 'boxcar'])
  for (const car of first) {
    // Built for metre gauge, on 1.435 m rails: stretch inside, 21.75 cm out beyond.
    expect(car.warp.scale).toBeCloseTo(1.435, 9)
    expect(car.warp.shift).toBeCloseTo(0.2175, 9)
    expect(car.warp.half).toBeCloseTo(0.5, 9)
    for (const distance of car.trucks) expect(distance).toBeLessThan(0.001)
  }
  await frames(page, 8)
  const later = await gear(page)
  // The train runs and its wheels roll.
  for (const [i, car] of later.entries()) expect(car.turn).not.toBeCloseTo(first[i].turn, 3)
  expect(shaders).toEqual([])
  expect(errors).toEqual([])
})

test('the Northern runs on Lichtensee with its rods on the drivers and its gear drawn in', async ({
  page,
  errors,
}) => {
  const shaders = shaderErrors(page)
  await servePacked(page)
  const layout = { ...lichtensee(), name: 'Steam on Lichtensee', version: 2 as const }
  const [train] = layout.trains
  train.vehicles = ['northern', 'northerntender', 'daycoach']
  delete train.route
  await importBoard(page, layout)
  await frames(page, 4)
  const first = await gear(page)
  expect(first.map((car) => car.kind)).toEqual(['northern', 'northerntender', 'daycoach'])
  for (const car of first) {
    // Built for standard gauge, on metre rails: drawn in by 21.75 cm on each side.
    expect(car.warp.scale).toBeCloseTo(1 / 1.435, 9)
    expect(car.warp.shift).toBeCloseTo(-0.2175, 9)
    expect(car.warp.half).toBeCloseTo(0.7175, 9)
    // Body pivots, the pilot and the trailing truck all stand on the rails.
    expect(car.trucks.length).toBe(car.kind === 'northern' ? 4 : 2)
    for (const distance of car.trucks) expect(distance).toBeLessThan(0.001)
  }
  const [engine] = first
  expect(engine.rodZ).toBeCloseTo(1.12 - 0.2175, 6)
  expect(engine.sideRod).toBeLessThan(0.001)
  await frames(page, 8)
  const [moving] = await gear(page)
  // The drivers turn, the crosshead slides and the side rod still holds every crank pin.
  expect(moving.turn).not.toBeCloseTo(engine.turn, 3)
  expect(moving.crosshead).not.toBeCloseTo(engine.crosshead, 4)
  expect(moving.sideRod).toBeLessThan(0.001)
  expect(shaders).toEqual([])
  expect(errors).toEqual([])
})
