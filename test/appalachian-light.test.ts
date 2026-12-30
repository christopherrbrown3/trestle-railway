import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  type BoxGeometry,
  type Mesh,
  Scene,
  type ShaderMaterial,
  Texture,
  type Vector4,
  type WebGLRenderer,
} from 'three'
import { RailGraph } from '../src/rail/index.ts'
import type { Maps } from '../src/view/materials.ts'
import { GOLDEN_HOUR, opening, openingHour } from '../src/view/operating.ts'
import { v } from '../src/view/parts.ts'
import { RIDGES, ridgeline, ridgePanorama, Sky } from '../src/view/sky.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout, lichtensee } from '../src/world/lichtensee.ts'
import type { Landscape, Layout } from '../src/world/types.ts'
import { wintertal } from '../src/world/wintertal.ts'

const maps = Object.fromEntries(
  [
    'grass',
    'scrub',
    'rock',
    'rock-n',
    'oak',
    'ballast',
    'ballast-n',
    'masonry',
    'masonry-n',
    'alps',
  ].map((name) => [name, Object.assign(new Texture(), { name })]),
) as Maps
const renderer = { toneMappingExposure: 1 } as WebGLRenderer
const backdrop = (scene: Scene) =>
  scene.children.find((o): o is Mesh<BoxGeometry, ShaderMaterial> => o.renderOrder === 10000)
    ?.material as ShaderMaterial

test('Appalachian boards open at golden hour and every other land keeps its own hour', () => {
  const board = (land: Landscape): Layout => ({ ...emptyLayout(), land })
  assert.equal(openingHour(board('appalachian')), GOLDEN_HOUR)
  assert.equal(openingHour(laurelgap()), GOLDEN_HOUR)
  assert.equal(opening(laurelgap()).time, GOLDEN_HOUR)
  assert.ok(GOLDEN_HOUR > 0.7 && GOLDEN_HOUR < 0.9)
  assert.equal(openingHour(board('alpine')), 0.15)
  assert.equal(openingHour(board('plain')), 0.15)
  assert.equal(openingHour(lichtensee()), 0.15)
  assert.equal(openingHour(wintertal()), 1.15)
})

test('switching between Alpine and Appalachian land swaps the backdrop and sun path both ways', () => {
  const scene = new Scene()
  const sky = new Sky(scene, maps, renderer)
  sky.setTime(GOLDEN_HOUR)
  const alps = backdrop(scene)
  const alpine = sky.direction.clone()
  assert.ok(alps.uniforms.atlas)
  // The Alps backdrop is exactly main's at 00ee71a.
  const shader = createHash('sha256')
    .update(alps.vertexShader + alps.fragmentShader)
    .digest('hex')
  assert.equal(shader.slice(0, 16), 'ee4540d190c3c584')
  assert.equal(scene.environment, maps.alps)

  let released = 0
  alps.addEventListener('dispose', () => released++)
  sky.setLand('appalachian')
  const ridged = backdrop(scene)
  assert.equal(released, 1, 'the sky out of sight gives up its program')
  assert.notEqual(ridged, alps)
  assert.equal(ridged.uniforms.panorama.value, scene.environment)
  assert.notEqual(scene.environment, maps.alps)
  assert.ok(sky.elevation >= 8 && sky.elevation <= 12, `sun ${sky.elevation}° up at golden hour`)
  assert.notDeepEqual(sky.direction.toArray(), alpine.toArray())
  const golden = sky.direction.clone()

  sky.setLand('alpine')
  assert.equal(backdrop(scene), alps)
  assert.equal(scene.environment, maps.alps)
  assert.deepEqual(sky.direction.toArray(), alpine.toArray())

  sky.setLand('appalachian')
  assert.equal(backdrop(scene), ridged, 'the ridge sky is made once and kept')
  assert.deepEqual(sky.direction.toArray(), golden.toArray())
  for (const land of ['winter', 'plain'] as const) {
    sky.setLand(land)
    assert.equal(backdrop(scene), alps)
  }
  sky.dispose()
})

test('Alpine light is exactly as it was before Appalachian land existed', () => {
  // Frozen from main at 00ee71a: sun direction, key, fill, haze and exposure through the day.
  const frozen = [
    [0, [0.6758, 0.6682, 0.3113], 3.3, 1.22, 0.46, 1.02, 0xffedd1, 0xc7d5d9],
    [0.15, [0.705, 0.6305, 0.3248], 3.246, 1.1975, 0.4375, 1.0305, 0xffe5c5, 0xccd0d1],
    [0.8, [0.8311, 0.4034, 0.3829], 3.012, 1.1, 0.34, 1.076, 0xffba7f, 0xe0baa8],
    [1.15, [0.8374, 0.3872, 0.3858], 2.571, 0.983, 0.2707, 1.0705, 0xf3ad85, 0xd6a690],
    [1.85, [0.6901, 0.6502, 0.3179], 0.849, 0.577, 0.0873, 0.9795, 0xadb9ea, 0x645156],
    [2, [0.6588, 0.6884, 0.3035], 0.48, 0.49, 0.048, 0.96, 0x98bbf9, 0x182442],
  ] as const
  const scene = new Scene()
  const sky = new Sky(scene, maps, renderer)
  for (const [hour, direction, sunlight, fill, ibl, exposure, sun, haze] of frozen) {
    sky.setTime(hour)
    for (const [i, value] of direction.entries())
      assert.ok(Math.abs(sky.direction.getComponent(i) - value) < 1e-4, `${hour} direction`)
    assert.ok(Math.abs(sky.sun.intensity - sunlight) < 1e-3, `${hour} sunlight`)
    assert.ok(Math.abs(sky.bounce.intensity - fill) < 1e-3, `${hour} fill`)
    assert.ok(Math.abs(scene.environmentIntensity - ibl) < 1e-3, `${hour} ibl`)
    assert.ok(Math.abs(renderer.toneMappingExposure - exposure) < 1e-3, `${hour} exposure`)
    assert.equal(sky.sun.color.getHex(), sun, `${hour} sun colour`)
    assert.equal(sky.haze.color.getHex(), haze, `${hour} haze`)
  }
  sky.dispose()
})

test('changing land releases inactive sky uploads and retains the same source for a return', () => {
  const scene = new Scene()
  const local = { ...maps, alps: new Texture() }
  const sky = new Sky(scene, local, renderer)
  let alpine = 0,
    ridge = 0
  local.alps.addEventListener('dispose', () => alpine++)
  sky.setLand('appalachian')
  const panorama = scene.environment
  assert.ok(panorama)
  panorama.addEventListener('dispose', () => ridge++)
  assert.equal(alpine, 1)
  sky.setLand('appalachian')
  assert.equal(ridge, 0)
  sky.setLand('winter')
  assert.equal(scene.environment, local.alps)
  assert.equal(ridge, 1)
  sky.setLand('appalachian')
  assert.equal(scene.environment, panorama)
  assert.equal(alpine, 2)
  sky.dispose()
})

test('Appalachian light is warm and low at the opening and dark at night without moonlight', () => {
  const scene = new Scene()
  const sky = new Sky(scene, maps, renderer)
  sky.setLand('appalachian')
  sky.setTime(GOLDEN_HOUR)
  const key = sky.sun.color
  assert.ok(key.r > key.g && key.g > key.b, 'a warm key light')
  const fill = sky.bounce.color
  assert.ok(fill.b > fill.r, 'cool, blue-violet shadows')
  const day = sky.sun.intensity
  sky.setTime(0)
  assert.ok(sky.elevation > 25 && sky.elevation < 40, 'a late October midday sun')
  sky.setTime(1.85)
  assert.ok(sky.sun.intensity < day * 0.15, 'no moonlight flood')
  assert.ok(sky.bounce.intensity < 0.4)
  sky.dispose()
})

test('four ridges stand 1.5 to 5 degrees above the horizon, paler and higher with distance', () => {
  const crests = ridgeline(512)
  assert.equal(crests.length, RIDGES.length)
  assert.deepEqual(ridgeline(512), crests)
  const means = crests.map((c) => c.reduce((a, b) => a + b) / c.length)
  for (const crest of crests) for (const h of crest) assert.ok(h >= 1.5 && h <= 5)
  for (let k = 1; k < 4; k++) assert.ok(means[k] > means[k - 1], `ridge ${k} stands behind`)
  // Each farther ridge still shows above the one in front somewhere round the horizon.
  for (let k = 1; k < 4; k++) assert.ok(crests[k].some((h, i) => h > crests[k - 1][i] + 0.2))
  const width = 128
  const sky = ridgePanorama(crests, width)
  const data = sky.image.data as Uint8Array
  const at = (u: number, v: number) => {
    const o = (Math.floor(v * (width / 2)) * width + Math.floor(u * width)) * 4
    return data[o] + data[o + 1] + data[o + 2]
  }
  assert.ok(at(0.5, 0.95) > at(0.5, 0.05), 'sky above, dark earth below')
  // Each strip has a copy of its neighbours at the ends, including the azimuth seam.
  const span = width - 2
  const rows = Math.ceil(crests[0].length / span)
  for (const [k, crest] of crests.entries()) {
    for (let row = 0; row < rows; row++)
      for (let x = 0; x < width; x++) {
        const sample = crest[(row * span + x - 1 + crest.length) % crest.length]
        assert.equal(data[((k * rows + row) * width + x) * 4 + 3], Math.round((sample / 6) * 255))
      }
  }
})

test('the gallery cabinet stands under each board, whatever its size', () => {
  const scene = new Scene()
  const sky = new Sky(scene, maps, renderer)
  for (const [width, depth] of [
    [640, 440],
    [280, 200],
  ]) {
    const layout: Layout = { ...emptyLayout(), land: 'appalachian', width, depth }
    const field = new Field(layout, new RailGraph(layout.network))
    sky.setLand('appalachian', field)
    const table = backdrop(scene).uniforms.table.value as Vector4
    assert.ok(table.x < width / 2 && table.x > width / 2 - 8, 'set back under the fascia')
    assert.ok(table.y < depth / 2 && table.y > depth / 2 - 8)
    assert.ok(table.z < field.floor && table.w < table.z - 40, 'a cabinet, then the floor')
  }
  sky.dispose()
})

test('the air takes the colour from far woods by day, never from the subject, and not by night', () => {
  const sky = new Sky(new Scene(), maps, renderer)
  sky.setLand('appalachian')
  sky.setTime(GOLDEN_HOUR)
  for (const radius of [21, 45, 130, 690]) {
    sky.frame(v(), radius)
    const { x: from, y: to, z: share } = sky.air
    assert.ok(from >= radius * 0.9 && to > from + 200, `${from} to ${to} m from ${radius} m`)
    if (radius < 200)
      assert.ok(share > 0.45 && share < 0.8, 'far woods keep a little of their colour')
    else assert.ok(share < 0.2, 'seen whole, the back of the board keeps its autumn')
  }
  sky.setTime(1.85)
  sky.frame(v(), 45)
  assert.ok(sky.air.z < 0.05, 'the lamps do that by night')
  sky.dispose()
})

test('every ramp in the sky and the river climbs, as GLSL requires', () => {
  // smoothstep is undefined when its first edge is not below its second, whatever one GPU does.
  for (const file of ['sky', 'landscape']) {
    const source = readFileSync(new URL(`../src/view/${file}.ts`, import.meta.url), 'utf8')
    const ramps = [...source.matchAll(/smoothstep\((-?[\d.]+),(-?[\d.]+),/g)]
    assert.ok(ramps.length > 10, file)
    for (const [text, low, high] of ramps) assert.ok(Number(low) < Number(high), `${file}: ${text}`)
    assert.doesNotMatch(source, /smoothstep\((\w+),-\1,/, file)
  }
})
