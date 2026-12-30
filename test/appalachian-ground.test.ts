import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import test from 'node:test'
import {
  Box3,
  BoxGeometry,
  type BufferGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  MeshStandardMaterial,
  MultiplyBlending,
  Texture,
  Vector3,
} from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { STRATA, strata, strataMap, topography, unseen } from '../src/view/landscape.ts'
import type { Maps } from '../src/view/materials.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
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

/**
 * A board with a river channel along x, trees and a tipple. The oak and the outcrop are pieces
 * with no model yet, as on the twin before K1.
 */
function hollow(land: Landscape) {
  // A plain standard-gauge board, as T1's Laurel Gap stub was before L1 built the layout.
  const layout: Layout = {
    ...emptyLayout('Hollow'),
    version: 2,
    gauge: 'standard',
    land,
    width: 120,
    depth: 80,
  }
  for (let x = -55; x <= 55; x += 5)
    layout.strokes.push({ x, z: 0, radius: 12, target: -3, delta: 0 })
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
  layout.pieces.push(piece('oak', 40, 25), piece('tipple', 40, -25), piece('outcrop', -30, 2))
  const field = new Field(layout, new RailGraph(layout.network))
  const earth = topography(field, maps)
  // The table: the earth beside a forest of card crowns, as the railway puts them together.
  const table = new Group()
  table.add(earth.group)
  return { layout, field, earth, table }
}

/** A forest group of alpha-tested card crowns, one instance at each spot. */
function forest(spots: [number, number][]) {
  const crowns = new InstancedMesh(
    new BoxGeometry(8, 10, 8),
    new MeshLambertMaterial({ alphaTest: 0.34 }),
    spots.length,
  )
  for (const [i, [x, z]] of spots.entries())
    crowns.setMatrixAt(i, new Matrix4().makeTranslation(x, 5, z))
  const group = new Group()
  group.add(crowns)
  return group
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

test('Appalachian ground has its own soil with litter under the drawn crowns and coal dust by the tipple', () => {
  const { field, earth, table } = hollow('appalachian')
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
  // It covers most of the picture, so only the blades and the gravel get the costly slanted filter.
  // The rest name their level, and the stone is read only on the ways the ground faces.
  assert.equal(program.fragmentShader.match(/texture2D\(/g)?.length, 2)
  assert.ok(!program.fragmentShader.includes('textureGrad('))
  assert.ok(program.uniforms.beds && program.uniforms.seam)
  // A closed stand of eight crowns and one tree alone in a clearing.
  const stand: [number, number][] = []
  for (let i = 0; i < 8; i++) stand.push([-45 + (i % 4) * 4, 20 + Math.floor(i / 4) * 4])
  table.add(forest([...stand, [-10, 30]]))
  earth.shade(field)
  earth.follow()
  const duff = earth.surface.geometry.getAttribute('duff')
  const index = (x: number, z: number) =>
    Math.round(z + field.layout.depth / 2) * field.stride + Math.round(x + field.layout.width / 2)
  assert.ok(duff.getX(index(-40, 22)) > 0.9, 'a carpet under the closed stand')
  const lone = duff.getX(index(-10, 30))
  assert.ok(lone > 0.6 && lone < 0.95, `a skirt under the lone tree (${lone})`)
  assert.ok(duff.getX(index(-10, 33)) < lone, 'thinning toward its edge')
  assert.equal(duff.getX(index(-10, 36)), 0, 'and none beyond it')
  assert.equal(duff.getX(index(40, 25)), 0, 'none under an oak piece that has no model yet')
  assert.ok(duff.getY(index(40, -25)) > 0.3, 'coal dust by the tipple')
  assert.equal(duff.getY(index(-40, 22)), 0)
  // The coal seam crops out once, 3.5 m above the tipple's ground.
  const seam = program.uniforms.seam.value as { x: number; y: number; z: number; w: number }
  assert.deepEqual([seam.x, seam.y, seam.z], [40, -25, 70])
  assert.ok(Math.abs(seam.w - (field.at(40, -25) + 3.5 + 0.04 * 40)) < 1e-6)
  // When the planting changes, the litter follows it.
  table.remove(table.children[1])
  earth.follow()
  assert.equal(duff.getX(index(-40, 22)), 0)
})

const sha = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 16)

test('black fines follow the coal heap at its scale and disappear when it is removed', () => {
  const { field, earth } = hollow('appalachian')
  const duff = earth.surface.geometry.getAttribute('duff')
  const at = (x: number) =>
    duff.getY((field.layout.depth / 2 + 23) * field.stride + field.layout.width / 2 + x)
  const heap = { ...field.layout.pieces[0], kind: 'coalpile' as const, x: 0, z: 23 }
  field.layout.pieces.push(heap)
  earth.shade(field)
  assert.ok(at(0) > 1.8 && at(4) <= 1)
  heap.scale = 2
  earth.shade(field)
  assert.ok(at(4) > 1.5)
  field.layout.pieces.pop()
  earth.shade(field)
  assert.equal(at(0), 0)
})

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
    // Beyond them is only the survey drawn while the ground is being shaped, behind its own switch.
    const drawn = program.fragmentShader
    const plain = drawn
      .replace(' winter, survey;', ' winter;')
      .replace(/ *\n {4}#ifndef LAID\n {4}if\(survey>0\.\)\{[\s\S]*?\n {4}\}\n {4}#endif\n\n/, '')
    assert.notEqual(plain, drawn)
    assert.ok(!plain.includes('survey'))
    assert.equal(sha(program.vertexShader + plain), 'b8a0c8bf50e9def5')
    assert.ok(earth.waterMat)
    assert.equal(sha(earth.waterMat.vertexShader + earth.waterMat.fragmentShader), 'd56639d40c0322c6')
    assert.equal(earth.surface.geometry.getAttribute('duff'), undefined)
    assert.ok(earth.waterMat && !('churn' in earth.waterMat.uniforms))
    assert.equal(earth.waterMat.uniforms.ice.value, land === 'winter' ? 0.7 : 0)
  }
})

test('piers and rocks in the river churn the water, leave a wake and scour, and wear a wet band', () => {
  const { field, earth, table } = hollow('appalachian')
  const river = earth.waterMat
  assert.ok(river && 'churn' in river.uniforms)
  // A bridge pier joins the earth group as the railway's bridges do; a rock stands in the
  // stream beside it, among the scenery.
  const bridges = new Group()
  const pier = new Mesh(new BoxGeometry(2, 12, 3), new MeshStandardMaterial())
  pier.position.set(6, 3, 0)
  bridges.add(pier)
  earth.group.add(bridges)
  const rocks = new Group()
  const rock = new Mesh(new BoxGeometry(1.6, 3, 1.6), new MeshStandardMaterial())
  rock.position.set(-15, 0, 3)
  rocks.add(rock)
  table.add(rocks)
  const before = earth.group.children.length
  earth.shade(field)
  earth.follow()
  const mask = river.uniforms.churn.value.image as { width: number; height: number; data: Uint8Array }
  const box = river.uniforms.churnBox.value as { x: number; y: number; z: number; w: number }
  const at = (x: number, z: number, channel: number) => {
    const i = Math.floor(((x - box.x) / box.z) * mask.width)
    const j = Math.floor(((z - box.y) / box.w) * mask.height)
    return mask.data[(j * mask.width + i) * 4 + channel]
  }
  const churn = (x: number, z: number) => at(x, z, 0)
  assert.ok(churn(6, -1.8) > 150, 'white water against the pier')
  assert.ok(churn(6, -3.5) < churn(6, -1.8), 'fading with distance across the stream')
  // The current runs along the channel, so the wake trails far down one side only.
  const flow = [at(6, 0, 1) / 127.5 - 1, at(6, 0, 2) / 127.5 - 1]
  assert.ok(Math.abs(flow[0]) > 0.9, `the current runs along the channel (${flow})`)
  const down = Math.sign(flow[0])
  assert.ok(churn(6 + down * 5, 0) > 60, 'a wake downstream')
  assert.equal(churn(6 - down * 5, 0), 0, 'quiet upstream')
  assert.ok(at(6, -1.8, 3) > 100 && at(6, -4, 3) === 0, 'scour only at the foot of the pier')
  assert.ok(churn(-15, 4.4) > 150, 'white water round the rock')
  assert.equal(churn(-30, 2), 0, 'none round an outcrop piece that has no model yet')
  assert.equal(churn(-40, -3), 0, 'a quiet pool away from them')
  // One skin, rebuilt in place, wears the wet band on the pier and the rock.
  assert.equal(earth.group.children.length, before)
  const band = earth.group.children.find(
    (o): o is Mesh =>
      o instanceof Mesh && (o.material as { blending?: number }).blending === MultiplyBlending,
  )
  assert.ok(band)
  band.geometry.computeBoundingBox()
  const bounds = band.geometry.boundingBox
  assert.ok(bounds && bounds.min.y < 0 && bounds.max.y > 0.6 && bounds.max.y < 1.3)
  assert.ok(bounds.min.x < -15 && bounds.max.x > 6.9 && bounds.max.x < 7.2)
  earth.follow()
  assert.equal(earth.group.children.length, before, 'nothing added when nothing changed')
})

test('the wet band frees a replaced skin only once no frame can still draw it', () => {
  const { earth, table } = hollow('appalachian')
  const river = earth.waterMat
  assert.ok(river)
  const band = earth.group.children.find(
    (o): o is Mesh =>
      o instanceof Mesh && (o.material as { blending?: number }).blending === MultiplyBlending,
  )
  assert.ok(band)
  const freed = new Set<BufferGeometry>()
  const watch = () => {
    const skin = band.geometry
    skin.addEventListener('dispose', () => freed.add(skin))
    return skin
  }
  const first = watch()
  earth.follow()
  const second = watch()
  assert.notEqual(second, first, 'the first look builds a skin')
  // follow runs inside a frame, whose render list still holds the skin it replaced.
  assert.ok(!freed.has(first), 'the skin being drawn stays alive')
  earth.follow()
  assert.equal(band.geometry, second, 'an unchanged table, compared object for object, keeps it')
  table.add(new Group())
  earth.follow()
  assert.notEqual(band.geometry, second)
  assert.ok(freed.has(first), 'the skin two rebuilds back is freed')
  assert.ok(!freed.has(second), 'and the one just replaced is not')
  river.dispose()
  assert.ok(freed.has(second), 'which goes with the river')
})

test('the river draws no reflection of what cannot show in it, and all that can', () => {
  // A reach of water 20 m square with things standing round it.
  const reaches = [new Box3(new Vector3(-10, 0, -10), new Vector3(10, 0, 10))]
  const put = (name: string, x: number, foot: number, tall: number, wide = 6) => {
    const mesh = new Mesh(new BoxGeometry(wide, tall, wide))
    mesh.name = name
    mesh.position.set(x, foot + tall / 2, 0)
    return mesh
  }
  const left = (...parts: Mesh[]) => {
    const thing = new Group().add(...parts)
    thing.updateMatrixWorld(true)
    return unseen(thing, reaches)
  }
  const bank = put('village-planks', 22, 2, 7)
  const knoll = put('village-brick', 120, 4, 7)
  const breaker = put('TippleHouse', 120, 4, 60)
  const oak = put('Crown', 200, 4, 9)
  assert.deepEqual(left(bank, knoll, breaker, oak), [knoll], 'only a low building far off')
  const frame = put('', 0, -30, 20, 400)
  assert.deepEqual(left(frame), [frame], 'the board has its frame below the water')
  const body = put('Body', 0, 30, 4),
    wheels = put('FrontBogie', 0, 29, 1)
  assert.deepEqual(left(body, wheels), [wheels], 'a deck hides the wheels of a car, not its sides')
  const lamp = put('', 30, 5, 0.4, 0.4),
    boulder = put('', 12, 0, 2, 3)
  for (const thing of [lamp, boulder]) thing.updateMatrixWorld()
  assert.deepEqual(unseen(lamp, reaches), [lamp], 'a signal lamp is a speck')
  assert.deepEqual(unseen(boulder, reaches), [])
})
