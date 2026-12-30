import type { InstancedMesh, MeshStandardMaterial, Object3D, PerspectiveCamera } from 'three'
import { encodeLayout } from '../src/library/index.ts'
import { FOLK, seedFor } from '../src/village/appalachian/folk.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

// The Blender townspeople go through the app's own decoders, shaders and level choice.
test('seven townspeople stand on an Appalachian board from one download', async ({
  page,
  errors,
}) => {
  test.setTimeout(150_000)
  let downloads = 0
  const complaints: string[] = []
  page.on('request', (request) => {
    if (request.url().endsWith('/village/people.glb')) downloads++
  })
  page.on('console', (message) => {
    const text = message.text()
    if (/people|shader|program|texture/i.test(text) && message.type() !== 'log') complaints.push(text)
  })
  const board: Layout = { ...emptyLayout('Townspeople', 'standard'), land: 'appalachian' }
  for (const [i, who] of FOLK.entries())
    board.pieces.push({
      id: who,
      kind: 'traveler',
      x: (i - 3) * 1.5,
      z: 0,
      yaw: 0,
      scale: 1,
      seed: seedFor(who, i),
      lift: 0,
    })
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'townspeople.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90_000 })

  // From here on the app draws its pictures from 9 m in front of them.
  await page.evaluate(() => {
    type Draw = (scene: Object3D, camera: PerspectiveCamera, focus: number, stop: number) => void
    const game = window.trestle.game as unknown as {
      camera: PerspectiveCamera
      field: { at(x: number, z: number): number }
      film: { draw: Draw }
    }
    const camera = game.camera.clone()
    const draw = game.film.draw.bind(game.film)
    game.film.draw = (scene, _camera, _focus, stop) => {
      const ground = game.field.at(0, 0)
      camera.position.set(0, ground + 1.6, 9)
      camera.lookAt(0, ground + 1, 0)
      camera.updateMatrixWorld()
      draw(scene, camera, 9, stop)
    }
  })
  const drawn = () =>
    page.evaluate(() => {
      const { scene } = window.trestle.game as unknown as { scene: Object3D }
      const all = (scene.getObjectByName('People')?.children ?? []) as InstancedMesh[]
      return all
        .filter((m) => m.visible)
        .map((m) => {
          const { map } = m.material as MeshStandardMaterial
          const compressed = (map as { isCompressedTexture?: boolean } | null)?.isCompressedTexture
          return `${m.name} ${m.count} ${compressed === true}`
        })
        .sort()
    })
  await frames(page, 2)
  // These browser tests open at Economy, which never draws the close level.
  const names = FOLK.map((who) => `${who[0].toUpperCase()}${who.slice(1)}_Mid 1 true`).sort()
  await expect.poll(drawn, { timeout: 45_000 }).toEqual(names)
  expect(downloads).toBe(1)
  expect(complaints).toEqual([])
  expect(errors).toEqual([])
})
