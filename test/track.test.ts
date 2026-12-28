import assert from 'node:assert/strict'
import test from 'node:test'
import {
  Box3,
  BoxGeometry,
  CylinderGeometry,
  type InstancedMesh,
  Matrix4,
  type Mesh,
  PerspectiveCamera,
  Raycaster,
  Texture,
  Vector3,
} from 'three'
import { addRailTemplate } from '../src/build/rail-tools.ts'
import { GAUGES, type Gauge, RailGraph, type Structure } from '../src/rail/index.ts'
import { structures } from '../src/view/engineering.ts'
import type { Maps } from '../src/view/materials.ts'
import { buildRail } from '../src/view/track.ts'
import { bedded, TrackDetail } from '../src/view/track-detail.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Landscape } from '../src/world/types.ts'

// Inspect the actual meshes without creating a WebGL context.
const maps = {
  oak: new Texture(),
  ballast: new Texture(),
  'ballast-n': new Texture(),
  masonry: new Texture(),
  'masonry-n': new Texture(),
  rock: new Texture(),
  'rock-n': new Texture(),
} as Maps
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-5, `${a} ≈ ${b}`)

test('track hardware keeps visible runs and restores them after a camera turn', () => {
  const layout = emptyLayout()
  layout.land = 'appalachian'
  layout.gauge = 'standard'
  addRailTemplate(layout, 'oval')
  const graph = new RailGraph(layout.network)
  const rails = buildRail(new Field(layout, graph), graph, maps)
  rails.updateMatrixWorld(true)
  const spikes = rails.getObjectByName('Spike heads') as InstancedMesh
  const detail = spikes.parent
  assert.ok(detail instanceof TrackDetail)
  const total = spikes.count
  const matrices = spikes.instanceMatrix.array.slice()
  const shades = spikes.instanceColor?.array.slice()
  const camera = new PerspectiveCamera(35, 1, 0.1, 2000)
  camera.position.set(0, 250, 250)
  camera.lookAt(0, 300, 500)
  camera.updateMatrixWorld(true)
  detail.update(camera)
  assert.equal(spikes.count, 0)

  const first = new Matrix4()
  spikes.getMatrixAt(0, first)
  const aim = new Vector3().setFromMatrixPosition(first)
  camera.position.copy(aim).add(new Vector3(0, 12, 1))
  camera.lookAt(aim)
  camera.updateMatrixWorld(true)
  detail.update(camera)
  const near = spikes.count
  assert.ok(near > 0 && near < total, `${near} of ${total} spikes are in the close view`)
  const drawn = spikes.instanceMatrix.array.slice(0, near * 16)

  // From far above, no pixel could show a spike head.
  camera.position.set(0, 1500, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld(true)
  detail.update(camera)
  assert.equal(spikes.count, 0)
  // A long lens brings all of them back.
  camera.fov = 8
  camera.aspect = 4
  camera.updateProjectionMatrix()
  detail.update(camera)
  assert.equal(spikes.count, total)
  assert.deepEqual(spikes.instanceMatrix.array, matrices)
  assert.deepEqual(spikes.instanceColor?.array, shades)

  camera.fov = 35
  camera.aspect = 1
  camera.updateProjectionMatrix()
  camera.position.copy(aim).add(new Vector3(0, 12, 1))
  camera.lookAt(aim)
  camera.updateMatrixWorld(true)
  detail.update(camera)
  assert.equal(spikes.count, near)
  assert.deepEqual(spikes.instanceMatrix.array.slice(0, near * 16), drawn)
})

test('track hardware is drawn without the faces that lie on the ties', () => {
  for (const [shape, sides] of [
    [new BoxGeometry(), 10],
    [new CylinderGeometry(0.5, 0.34, 1, 6), 18],
  ] as const) {
    const { index, attributes } = bedded(shape)
    assert.equal((index?.count ?? 0) / 3, sides)
    for (const i of index?.array ?? []) assert.ok(attributes.normal.getY(i) > -0.99)
  }
})
function line(gauge: Gauge, structure: Structure = 'ground', land: Landscape = 'plain') {
  const layout = emptyLayout()
  layout.gauge = gauge
  layout.land = land
  layout.network.nodes = [
    { id: 'a', x: -33.5, y: 16, z: 0 },
    { id: 'b', x: 33.5, y: 16, z: 0 },
  ]
  layout.network.tracks = [{ id: 'track', a: 'a', b: 'b', structure }]
  const graph = new RailGraph(layout.network)
  return { layout, graph, field: new Field(layout, graph) }
}

function transforms(mesh: InstancedMesh) {
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new Matrix4()
    mesh.getMatrixAt(i, matrix)
    return {
      scale: new Vector3().setFromMatrixScale(matrix),
      at: new Vector3().setFromMatrixPosition(matrix),
      skew: Math.atan2(matrix.elements[8], matrix.elements[10]),
    }
  })
}

for (const gauge of ['metre', 'standard'] as const) {
  const profile = GAUGES[gauge]
  test(`${gauge} gauge measures between rail faces, with embedded ties and sloped shoulders`, () => {
    const { graph, field } = line(gauge)
    const root = buildRail(field, graph, maps)
    const heads = root.getObjectByName('Rail heads') as Mesh
    const rail = heads.geometry.getAttribute('position')
    const edges = Array.from({ length: rail.count }, (_, i) => rail.getZ(i))
    close(
      Math.min(...edges.filter((z) => z > 0)) - Math.max(...edges.filter((z) => z < 0)),
      profile.gauge,
    )
    const ballast = root.getObjectByName('Ballast') as Mesh
    const gravel = ballast.geometry.getAttribute('position')
    const bed = gravel.getY(0)
    for (let i = 0; i < gravel.count; i++)
      close(
        Math.abs(gravel.getZ(i)),
        gravel.getY(i) === bed ? profile.ballastTop : profile.ballastToe,
      )
    const foot = new Box3().setFromObject(ballast).min.y
    assert.ok(foot < bed - 0.3)
    // At each buffer the shoulder should continue across the end of the bed.
    for (const side of [-1, 1]) {
      const ray = new Raycaster(new Vector3(side * 35, (bed + foot) / 2, 0), new Vector3(-side, 0, 0))
      const [end] = ray.intersectObject(ballast)
      assert.ok(end, 'the end of the ballast is open under the buffer')
      close(Math.abs(end.point.x), 33.5 + (profile.ballastToe - profile.ballastTop) / 2)
      const railCentre = (profile.gauge / 2 + Math.max(...edges)) / 2
      for (const z of [-railCentre, railCentre]) {
        ray.ray.origin.set(side * 35, 16 - 0.08, z)
        const [web] = ray.intersectObject(root)
        close(Math.abs(web.point.x), 33.5)
      }
    }

    const ties = root.getObjectByName('Ties') as InstancedMesh
    const timbers = transforms(ties)
    assert.equal(ties.count, Math.round(67 / profile.tieSpacing))
    for (const [i, { scale, at, skew }] of timbers.entries()) {
      close(scale.z, profile.tie)
      assert.ok(Math.abs(at.x - ((i + 0.5) * profile.tieSpacing - 33.5)) <= 0.00501)
      assert.ok(Math.abs(skew) <= Math.PI / 360)
      assert.ok(at.y - scale.y / 2 < bed && at.y + scale.y / 2 > bed)
    }
    if (gauge === 'standard') {
      assert.ok(timbers.some((t) => Math.abs(t.skew) > 0.005))
      assert.ok(timbers.some((t) => Math.abs(t.at.x % 0.5) > 0.252))
      const colors = ties.instanceColor
      assert.ok(colors && new Set(timbers.map((_, i) => colors.getX(i))).size > 4)
      const plates = transforms(root.getObjectByName('Fastenings') as InstancedMesh)
      const spikes = transforms(root.getObjectByName('Spike heads') as InstancedMesh)
      assert.equal(plates.length, timbers.length * 2)
      assert.equal(spikes.length, timbers.length * 4)
      close(plates[0].at.y - plates[0].scale.y / 2, timbers[0].at.y + timbers[0].scale.y / 2)
      close(plates[0].at.y + plates[0].scale.y / 2, 16 - 0.149)
      close(spikes[0].at.y - spikes[0].scale.y / 2, 16 - 0.149)
      const again = buildRail(field, graph, maps).getObjectByName('Ties') as InstancedMesh
      assert.deepEqual(again.instanceMatrix.array, ties.instanceMatrix.array)
      assert.deepEqual(again.instanceColor?.array, ties.instanceColor?.array)
    }
  })

  test(`${gauge} gauge uses longer ties at switches and planks over a road crossing`, () => {
    const layout = emptyLayout()
    layout.gauge = gauge
    addRailTemplate(layout, 'passing')
    layout.lanes = [
      {
        width: 4,
        points: [
          [0, -65],
          [0, -30],
        ],
      },
    ]
    const graph = new RailGraph(layout.network)
    const root = buildRail(new Field(layout, graph), graph, maps)
    const ties = transforms(root.getObjectByName('Ties') as InstancedMesh)
    close(Math.max(...ties.map((t) => t.scale.z)), profile.switchTie)
    const planks = root.getObjectByName('Crossing planks') as InstancedMesh
    assert.ok(planks.count > 0)
    for (const { at } of transforms(planks)) assert.ok(Math.abs(at.x) < 2.5 && at.z < -45)
  })

  test(`${gauge} gauge keeps viaduct railings and tunnel walls outside the loading gauge`, () => {
    for (const structure of ['bridge', 'tunnel'] as const) {
      const { graph, field } = line(gauge, structure)
      const root = structures(field, graph, maps)
      root.updateMatrixWorld()
      for (const sign of [-1, 1]) {
        const y = structure === 'bridge' ? 0.59 : 2
        const ray = new Raycaster(new Vector3(0, 16 + y, 0), new Vector3(0, 0, sign))
        const [hit] = ray.intersectObject(root)
        assert.ok(hit.distance > profile.clear && hit.distance < profile.clear + 0.8)
      }
      if (structure === 'tunnel') {
        const roof = new Raycaster(new Vector3(0, 16, 0), new Vector3(0, 1, 0))
        assert.ok(roof.intersectObject(root)[0].distance >= profile.clearHeight)
      }
    }
  })
}

test('only metre track on Alpine and plain land has masts and overhead wire', () => {
  for (const gauge of ['metre', 'standard'] as const) {
    for (const land of ['alpine', 'plain', 'winter', 'appalachian'] as const) {
      const { field, graph } = line(gauge, 'ground', land)
      const root = buildRail(field, graph, maps)
      const top = new Box3().setFromObject(root).max.y - 16
      if (gauge === 'metre' && (land === 'alpine' || land === 'plain')) assert.ok(top > 6)
      else assert.ok(top < 1, `${gauge} ${land} has an overhead fitting at ${top}`)
    }
  }
})
