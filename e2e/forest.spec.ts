import type { InstancedMesh, Scene } from 'three'
import { encodeLayout } from '../src/library/index.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Layout } from '../src/world/types.ts'
import { expect, frames, test } from './fixture.ts'

test('plant the autumn forest and place both stone kinds on Appalachian land', async ({
  page,
  errors,
}) => {
  test.setTimeout(180000)
  const shaders: string[] = []
  page.on('console', (message) => {
    if (/shader error|invalid_operation/i.test(message.text())) shaders.push(message.text())
  })
  const board: Layout = {
    ...emptyLayout('Autumn'),
    version: 2,
    land: 'appalachian',
    gauge: 'standard',
  }
  await page.getByRole('button', { name: 'Layouts', exact: true }).click()
  const chooser = page.waitForEvent('filechooser')
  await page.getByRole('button', { name: 'Import file', exact: true }).click()
  await (await chooser).setFiles({
    name: 'woodland.json',
    mimeType: 'application/json',
    buffer: Buffer.from(encodeLayout(board)),
  })
  await expect(page.locator('#modal')).toBeHidden({ timeout: 90000 })
  const layout = () => page.evaluate(() => window.trestle.game.layout as unknown as Layout)
  await expect.poll(async () => (await layout()).land).toBe('appalachian')
  await page.getByRole('button', { name: 'Build', exact: true }).click()
  await page.getByRole('button', { name: /^Scenery/ }).click()
  await frames(page, 6)
  const kinds = ['oak', 'maple', 'poplar', 'laurel', 'outcrop', 'coalpile']
  for (const [i, kind] of kinds.entries()) {
    await page.locator(`[data-action=ed-kind-${kind}]`).click()
    const { x, y } = await page.evaluate(
      (u) => {
        const { game } = window.trestle
        return game.project(new game.camera.position.constructor(u, 5, 0))
      },
      (i - 2.5) * 36,
    )
    await page.mouse.click(x, y)
    await expect
      .poll(async () => (await layout()).pieces.map((p) => p.kind), { timeout: 45000 })
      .toEqual(kinds.slice(0, i + 1))
    await expect.poll(() => page.evaluate(() => window.trestle.editor.session.busy)).toBe(false)
  }
  await frames(page, 2)
  // A successful edit alone would also pass with the missing stand-ins.
  const drawn = await page.evaluate(() => {
    const { scene } = window.trestle.game as unknown as { scene: Scene }
    const result: string[] = []
    scene.traverseVisible((object) => {
      const mesh = object as InstancedMesh
      if (mesh.isInstancedMesh && mesh.count && /-(near|middle|far)$/.test(mesh.name))
        result.push(mesh.name.split('-')[0])
    })
    return result
  })
  expect(drawn.map((kind) => (kind === 'rhododendron' ? 'laurel' : kind)).sort()).toEqual(
    [...kinds].sort(),
  )
  expect(shaders).toEqual([])
  expect(errors).toEqual([])
})
