// What keeps the number of shader programs down. Each of these changes no pixel.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Group, Mesh, MeshDepthMaterial, MeshStandardMaterial, Texture } from 'three'
import { spanFinish } from '../src/view/bridges/span.ts'
import '../src/view/camera-film.ts'
import type { Maps } from '../src/view/materials.ts'
import { Batch } from '../src/view/parts.ts'

test('an opaque shadow drops the colour map, and a cut-out one keeps it', () => {
  const map = new Texture()
  const solid = new MeshDepthMaterial({ map })
  const leaves = new MeshDepthMaterial({ map, alphaTest: 0.5 })
  for (const depth of [solid, leaves])
    new Mesh().onBeforeShadow(
      ...([null, null, null, null, null, depth, null] as never as Parameters<Mesh['onBeforeShadow']>),
    )
  assert.equal(solid.map, null)
  assert.equal(leaves.map, map)
})

test('an empty batch is never drawn, so it compiles nothing', () => {
  const batch = new Batch()
  assert.equal(batch.mount(new Group(), new MeshStandardMaterial()).visible, false)
  batch.put(new Group().position, 1, 1, 1, 0xffffff)
  assert.equal(batch.mount(new Group(), new MeshStandardMaterial()).visible, true)
})

test('steel and timber spans share a program and keep their own maps', () => {
  const maps = { oak: new Texture(), rock: new Texture() } as Maps
  const [steel, timber] = [false, true].map((wood) => {
    const material = spanFinish(maps, wood)
    const shader = {
      uniforms: {} as Record<string, { value: unknown }>,
      vertexShader: '#include <begin_vertex>',
      fragmentShader: '#include <map_fragment>',
    }
    material.onBeforeCompile(shader as never, null as never)
    return { material, shader }
  })
  assert.equal(steel.material.customProgramCacheKey(), timber.material.customProgramCacheKey())
  assert.equal(steel.shader.fragmentShader, timber.shader.fragmentShader)
  assert.equal(steel.shader.vertexShader, timber.shader.vertexShader)
  assert.equal(steel.shader.uniforms.timber.value, false)
  assert.equal(timber.shader.uniforms.timber.value, true)
  assert.equal(steel.material.map, maps.rock)
  assert.equal(timber.material.map, maps.oak)
})
