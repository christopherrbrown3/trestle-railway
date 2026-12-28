import type { InstancedMesh, Object3D } from 'three'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

test('place a house, company store and chapel on an Appalachian board', async ({ page, errors }) => {
  test.setTimeout(180000)
  const board: Layout = {
    ...emptyLayout('Coal town'),
    version: 2,
    land: 'appalachian',
    gauge: 'standard',
  }
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'town.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90000 })
  const layout = () => page.evaluate(() => window.trestle.game.layout as unknown as Layout)
  await expect.poll(async () => (await layout()).land).toBe('appalachian')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await frames(page, 6)
  const kinds = ['camphouse', 'store', 'chapel']
  const maps = new Set<string>()
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname
    if (response.ok() && path.startsWith('/village/')) maps.add(path.slice('/village/'.length))
  })
  for (const [i, kind] of kinds.entries()) {
    await page.locator(`[data-action=ed-kind-${kind}]`).click()
    const { x, y } = await page.evaluate(
      (x) => {
        const { game } = window.trestle
        return game.project(new game.camera.position.constructor(x, 5, 0))
      },
      (i - 1) * 26,
    )
    await page.mouse.click(x, y)
    await expect
      .poll(async () => (await layout()).pieces.map((p) => p.kind), { timeout: 45000 })
      .toEqual(kinds.slice(0, i + 1))
    await expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
  }
  await frames(page, 2)
  // The models stand on the board, and none of the outlines that held their places.
  expect([...maps]).toEqual(expect.arrayContaining(['town.glb']))
  const stands = await page.evaluate(() => {
    const { scene } = window.trestle.game as unknown as { scene: Object3D }
    const town = (scene.getObjectByName('Town')?.children ?? []) as InstancedMesh[]
    return {
      models: town.filter((m) => m.visible).map((m) => [m.name.split('_')[0], m.count]),
      outline: !!scene.getObjectByName('village/lime'),
    }
  })
  expect(stands.models.sort()).toEqual([
    ['Chapel', 1],
    [expect.stringMatching(/^House/), 1],
    ['Store', 1],
  ])
  expect(stands.outline).toBe(false)
  expect(errors).toEqual([])
})
