import type {
  CanvasTexture,
  InstancedBufferGeometry,
  InstancedMesh,
  Mesh,
  Scene,
  WebGLRenderer,
} from 'three'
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
  // Track the actual GPU handles. The canvas images stay cached for the return trip.
  const alpine = await page.evaluateHandle(() => {
    const { scene, film } = window.trestle.game as unknown as {
      scene: Scene
      film: { renderer: WebGLRenderer }
    }
    const maps = new Set<WebGLTexture>()
    scene.traverse((object) => {
      const map = ((object as Mesh).material as { map?: CanvasTexture } | undefined)?.map
      if (!map?.isCanvasTexture || map.image.width !== 512 || map.image.height !== 256) return
      const handle = (film.renderer.properties.get(map) as { __webglTexture?: WebGLTexture })
        .__webglTexture
      if (handle) maps.add(handle)
    })
    return { gl: film.renderer.getContext(), maps }
  })
  const resident = () =>
    alpine.evaluate(({ gl, maps }) => [...maps].filter((m) => gl.isTexture(m)).length)
  expect(await resident()).toBe(3)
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
  // A successful edit alone would also pass with nothing on the board.
  const drawn = await page.evaluate(() => {
    const { scene } = window.trestle.game as unknown as { scene: Scene }
    const stones: string[] = []
    let plants = 0
    scene.traverseVisible((object) => {
      const mesh = object as InstancedMesh
      if (/^(outcrop|coalpile)\d-(near|far)$/.test(mesh.name) && mesh.count)
        stones.push(mesh.name.split(/\d/)[0])
      // Every plant throws a shadow, whatever level the camera sees it at.
      if (/^woods-shade-(flat|round)$/.test(mesh.name))
        plants += (mesh as unknown as Mesh<InstancedBufferGeometry>).geometry.instanceCount
    })
    const crowns = scene.getObjectByName('woods-crowns') as InstancedMesh
    return { plants, crowns: crowns.count, stones: stones.sort() }
  })
  expect(drawn).toEqual({ plants: 4, crowns: 4, stones: ['coalpile', 'outcrop'] })
  expect(await resident()).toBe(0)
  await alpine.dispose()
  expect(shaders).toEqual([])
  expect(errors).toEqual([])
})
