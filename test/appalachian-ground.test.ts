import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Texture } from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { STRATA, strata, strataMap, topography } from '../src/view/landscape.ts'
import type { Maps } from '../src/view/materials.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import type { Landscape, Layout, Placement } from '../src/world/types.ts'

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

/** A board with a pool dug into it, a pier standing in the water, trees and a tipple. */
function hollow(land: Landscape) {
  const layout: Layout = { ...laurelgap(), land, width: 120, depth: 80 }
  layout.strokes.push({ x: 0, z: 0, radius: 30, target: -3, delta: 0 })
  const piece = (kind: Placement['kind'], x: number, z: number, scale = 1): Placement => ({
    id: `${kind}-${x}-${z}`,
    kind,
    x,
    z,
    yaw: 0,
    scale,
    lift: 0,
    seed: 3,
  })
  layout.pieces.push(piece('oak', -40, 25), piece('tipple', 40, -25), piece('outcrop', -6, 6, 1))
  const field = new Field(layout, new RailGraph(layout.network))
  const earth = topography(field, maps)
  return { layout, field, earth }
}

test('the rock column repeats from the seed, with uneven beds and thin shale partings', () => {
  const beds = strata(1941)
  assert.deepEqual(strata(1941), beds)
  assert.notDeepEqual(strata(1942), beds)
  assert.equal(beds[0].bottom, STRATA.base)
  const top = beds.at(-1)
  assert.ok(top && top.top + top.parting >= STRATA.base + STRATA.step * STRATA.size)
  for (const [i, bed] of beds.entries()) {
    const thickness = bed.top - bed.bottom
    assert.ok(thickness >= 0.4 - 1e-9 && thickness <= 1.6 + 1e-9, `bed ${i} is ${thickness} m`)
    assert.ok(bed.parting >= 0.1 && bed.parting <= 0.2, `parting ${i} is ${bed.parting} m`)
    assert.ok(bed.tone >= 0 && bed.tone <= 1)
    if (i) assert.ok(Math.abs(bed.bottom - (beds[i - 1].top + beds[i - 1].parting)) < 1e-9)
  }
  // Never evenly spaced: thin and thick beds both occur, and thicknesses spread widely.
  const thick = beds.map((b) => b.top - b.bottom)
  const mean = thick.reduce((a, b) => a + b) / thick.length
  const spread = Math.sqrt(thick.reduce((a, b) => a + (b - mean) ** 2, 0) / thick.length)
  assert.ok(spread > 0.2, `spread ${spread}`)
  assert.ok(thick.some((t) => t < 0.6) && thick.some((t) => t > 1.3))
  // Buff and tan beds, with a few rusty and grey silty ones.
  assert.ok(beds.some((b) => b.tone > 0.86) && beds.some((b) => b.tone < 0.12))
})

test('the bed table the ground shader reads follows the seed and marks partings and ledges', () => {
  const beds = strata(7)
  const map = strataMap(beds)
  const data = map.image.data as Uint8Array
  assert.equal(map.image.width, STRATA.size)
  assert.deepEqual(strataMap(strata(7)).image.data, data)
  assert.notDeepEqual(strataMap(strata(8)).image.data, data)
  const texel = (h: number) => Math.floor((h - STRATA.base) / STRATA.step) * 4
  const bed = beds.find((b) => b.bottom > 10 && b.top - b.bottom > 0.8 && b.parting > 0.15)
  assert.ok(bed)
  // Shale fills the parting and not the bed.
  assert.ok(data[texel(bed.top + bed.parting / 2) + 1] > 200)
  assert.equal(data[texel((bed.bottom + bed.top) / 2) + 1], 0)
  // The bed's rounded top tips up into the light; the foot of the bed above tips down.
  assert.ok(data[texel(bed.top - 0.04) + 2] > 150)
  assert.ok(data[texel(bed.top + bed.parting + 0.03) + 2] < 110)
  // Seep stains start at the parting and fade a metre and more down the face.
  assert.ok(data[texel(bed.top - 0.03) + 3] < 10)
  assert.ok(data[texel(bed.bottom + 0.03) + 3] > data[texel(bed.top - 0.2) + 3])
})

test('Appalachian ground has its own soil with litter under trees and coal dust by the tipple', () => {
  const { field, earth } = hollow('appalachian')
  const surface = earth.surface.material as MeshStandardMaterial
  assert.equal(surface.customProgramCacheKey(), 'turf-appalachian')
  const program = {
    uniforms: {} as Record<string, { value: unknown }>,
    vertexShader: '#include <begin_vertex>',
    fragmentShader:
      '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>',
  }
  surface.onBeforeCompile(program as never, undefined as never)
  assert.ok(program.fragmentShader.includes('textureLod(beds'))
  assert.ok(program.uniforms.beds && program.uniforms.seam)
  earth.shade(field)
  const duff = earth.surface.geometry.getAttribute('duff')
  const index = (x: number, z: number) =>
    Math.round(z + field.layout.depth / 2) * field.stride + Math.round(x + field.layout.width / 2)
  assert.ok(duff.getX(index(-40, 25)) > 0.3, 'leaf litter under the oak')
  assert.equal(duff.getX(index(40, 25)), 0, 'none in the open')
  assert.ok(duff.getY(index(40, -25)) > 0.3, 'coal dust by the tipple')
  assert.equal(duff.getY(index(-40, 25)), 0)
  // The coal seam crops out once, 3.5 m above the tipple's ground.
  const seam = program.uniforms.seam.value as { x: number; y: number; z: number; w: number }
  assert.deepEqual([seam.x, seam.y, seam.z], [40, -25, 70])
  assert.ok(Math.abs(seam.w - (field.at(40, -25) + 3.5 + 0.04 * 40)) < 1e-6)
})

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)

test('Alpine and winter ground keep their own soil, lake and frost', () => {
  for (const land of ['alpine', 'winter'] as const) {
    const { earth } = hollow(land)
    const surface = earth.surface.material as MeshStandardMaterial
    assert.equal(surface.customProgramCacheKey(), land === 'winter' ? 'turf-frost' : 'turf')
    // The shaders are exactly main's at 00ee71a, so these lands look as they did.
    const program = {
      uniforms: {},
      vertexShader: '#include <begin_vertex>',
      fragmentShader:
        '#include <map_fragment>\n#include <roughnessmap_fragment>\n#include <normal_fragment_maps>',
    }
    surface.onBeforeCompile(program as never, undefined as never)
    assert.equal(sha(program.vertexShader + program.fragmentShader), 'b8a0c8bf50e9def5')
    assert.ok(earth.waterMat)
    assert.equal(sha(earth.waterMat.vertexShader + earth.waterMat.fragmentShader), 'd56639d40c0322c6')
    assert.equal(earth.surface.geometry.getAttribute('duff'), undefined)
    assert.ok(earth.waterMat && !('churn' in earth.waterMat.uniforms))
    assert.equal(earth.waterMat.uniforms.ice.value, land === 'winter' ? 0.7 : 0)
  }
})

test('piers and rocks in the river churn the water around them and wear a wet band', () => {
  const { field, earth } = hollow('appalachian')
  const river = earth.waterMat
  assert.ok(river && 'churn' in river.uniforms)
  // A bridge pier, standing in the pool, joins the earth group as the railway's bridges do.
  const bridges = new Group()
  const pier = new Mesh(new BoxGeometry(2, 12, 3), new MeshStandardMaterial())
  pier.position.set(6, 3, -4)
  bridges.add(pier)
  earth.group.add(bridges)
  const before = earth.group.children.length
  earth.shade(field)
  const mask = river.uniforms.churn.value.image as { width: number; height: number; data: Uint8Array }
  const box = river.uniforms.churnBox.value as { x: number; y: number; z: number; w: number }
  const churn = (x: number, z: number) => {
    const i = Math.floor(((x - box.x) / box.z) * mask.width)
    const j = Math.floor(((z - box.y) / box.w) * mask.height)
    return mask.data[j * mask.width + i]
  }
  assert.ok(churn(6, -1.8) > 150, 'white water against the pier')
  assert.ok(churn(6, -0.5) < churn(6, -1.8), 'fading with distance')
  assert.equal(churn(-4, -8), 0, 'a quiet pool away from it')
  assert.ok(churn(-6, 8) > 100, 'and round the rock in the stream')
  assert.equal(earth.group.children.length, before + 1, 'one wet band for the piers')
  const band = earth.group.children.at(-1) as Mesh
  band.geometry.computeBoundingBox()
  const bounds = band.geometry.boundingBox
  assert.ok(bounds && bounds.min.y < 0 && bounds.max.y < 1 && bounds.max.y > 0.3)
  assert.ok(bounds.min.x > 4.8 && bounds.max.x < 7.2)
  earth.shade(field)
  assert.equal(earth.group.children.length, before + 1, 'found once per earth')
})
