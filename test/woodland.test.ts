import assert from 'node:assert/strict'
import test from 'node:test'
import { InstancedMesh, type LOD, Matrix4, PerspectiveCamera, Texture, Vector3 } from 'three'
import { placePiece, SCENERY } from '../src/editor/scenery.ts'
import { PIECE_COST } from '../src/library/index.ts'
import { RailGraph } from '../src/rail/index.ts'
import { woodland } from '../src/view/forest.ts'
import type { Maps } from '../src/view/materials.ts'
import { Field } from '../src/world/field.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Kind, Layout, Placement } from '../src/world/types.ts'

const kinds = ['oak', 'maple', 'poplar', 'laurel', 'outcrop', 'coalpile'] as const
const maps = {
  rock: new Texture(),
  'rock-n': new Texture(),
  ballast: new Texture(),
  'ballast-n': new Texture(),
} as Maps
const atlas = new Texture()
// Appalachian land has Laurel Gap's relief, so level the origin to the plain board's 5 m.
const board: Layout = {
  ...emptyLayout(),
  land: 'appalachian',
  gauge: 'standard',
  version: 2,
  strokes: [{ x: 0, z: 0, radius: 40, target: 5, delta: 0 }],
}
const graph = new RailGraph(board.network)
const ground = new Field(board, graph)
const piece = (kind: Kind, seed: number, x = 0, z = 0): Placement => ({
  id: `piece-${seed}`,
  kind,
  seed,
  x,
  z,
  lift: 0,
  scale: 1,
  yaw: 0,
})
function view(lod: LOD, x = 0, y = 7, z = 6) {
  const camera = new PerspectiveCamera(40, 1.6, 0.2, 1550)
  camera.position.set(x, y, z)
  camera.lookAt(0, 6, 0)
  camera.updateMatrixWorld()
  lod.update(camera)
  return lod.children.filter(
    (mesh): mesh is InstancedMesh => mesh.visible && mesh instanceof InstancedMesh,
  )
}
function close(kind: Kind, seed: number, field = ground) {
  const meshes = view(woodland(field, [piece(kind, seed)], maps, atlas))
  assert.equal(meshes.length, 1)
  const [mesh] = meshes
  assert.equal(mesh.count, 1)
  assert.match(mesh.name, /-near$/)
  return mesh
}

test('woodland geometry, tint and planting repeat from the seed and vary between neighbours', () => {
  for (const kind of kinds) {
    const a = close(kind, 1),
      b = close(kind, 1),
      c = close(kind, 2)
    for (const name of ['position', 'normal', 'color', 'uv']) {
      const values = a.geometry.getAttribute(name).array
      assert.ok(values.every(Number.isFinite), kind)
      assert.deepEqual(values, b.geometry.getAttribute(name).array)
    }
    assert.deepEqual(a.instanceColor?.array, b.instanceColor?.array)
    assert.deepEqual(a.instanceMatrix.array, b.instanceMatrix.array)
    assert.notDeepEqual(a.geometry.attributes.position.array, c.geometry.attributes.position.array)
    assert.notDeepEqual(a.instanceMatrix.array, c.instanceMatrix.array)
    assert.notDeepEqual(a.instanceColor?.array, c.instanceColor?.array)
  }
  assert.deepEqual([close('laurel', 1).name, close('laurel', 2).name].sort(), [
    'laurel-near',
    'rhododendron-near',
  ])
})

test('autumn colours stay on Appalachian land and shared trees keep a green contingent', () => {
  const alpine = new Field(emptyLayout(), graph)
  for (const kind of ['oak', 'maple', 'poplar'] as const) {
    const autumn = close(kind, 3)
    const summer = close(kind, 3, alpine)
    assert.deepEqual(autumn.instanceMatrix.array, summer.instanceMatrix.array)
    assert.notDeepEqual(autumn.instanceColor?.array, summer.instanceColor?.array)
  }
  assert.equal(close('pine', 2).name, 'hemlock-near')
  assert.deepEqual(
    close('birch', 3).instanceColor?.array,
    close('maple', 3, alpine).instanceColor?.array,
  )
  const old = woodland(alpine, [piece('pine', 1), piece('birch', 2)], maps, atlas)
  assert.equal(old.children.length, 0)
})

test('instanced scenery fits the registered extents and triangle caps at every detail level', () => {
  for (const kind of kinds) {
    const info = SCENERY[kind]
    const limit = kind === 'outcrop' ? 400 : kind === 'laurel' || kind === 'coalpile' ? 300 : 450
    assert.equal(PIECE_COST[kind] ?? 0, 0)
    const lod = woodland(ground, [piece(kind, 1), piece(kind, 2)], maps, atlas)
    for (const mesh of lod.children) {
      assert.ok(mesh instanceof InstancedMesh)
      const g = mesh.geometry
      assert.ok(g.index && g.index.count / 3 <= limit, mesh.name)
      g.computeBoundingBox()
      const { min, max } = g.boundingBox
      assert.ok(min.y < 0 && max.y > info.height * 0.85 && max.y <= info.height + 0.00001, mesh.name)
      assert.ok(Math.max(-min.x, max.x) <= info.half[0] + 0.00001, mesh.name)
      assert.ok(Math.max(-min.z, max.z) <= info.half[1] + 0.00001, mesh.name)
    }
  }
})

test('hardwood crowns have three or more leaf tones, a flared bole, and a clear lower trunk', () => {
  for (const [kind, height, clear] of [
    ['oak', 18, 1.8],
    ['maple', 15, 1.4],
    ['poplar', 24, 9],
  ] as const) {
    for (const seed of [1, 2]) {
      const { geometry: g } = close(kind, seed)
      const { position: p, uv, color } = g.attributes
      const tones = new Set<number>()
      let flare = 0,
        trunk = 0,
        reach = 0,
        top = 0,
        lowest = Infinity
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i),
          r = Math.hypot(p.getX(i), p.getZ(i))
        // Wood uses the bottom-right atlas tile.
        if (uv.getX(i) > 0.75 && uv.getY(i) < 0.5) {
          if (y < 0.2) flare = Math.max(flare, r)
          if (y > 0.6 && y < 1.15) trunk = Math.max(trunk, r)
          if (kind === 'poplar' && y > 0.6 && y < 9) assert.ok(r < 0.45)
        } else {
          tones.add(color.getX(i))
          reach = Math.max(reach, r)
          top = Math.max(top, y)
          lowest = Math.min(lowest, y)
        }
      }
      assert.ok(tones.size >= 3)
      assert.ok(trunk > 0.25 && flare > trunk * 1.3, kind)
      assert.ok(
        reach > SCENERY[kind].half[0] * 0.92 && lowest >= clear && Math.abs(top - height) < 0.01,
        kind,
      )
    }
  }
})

test('shrub stems, low leaves, stone bases and coal skirts meet the grade on both sides of a bank', () => {
  const field = new Field(board, graph)
  for (const slope of [-0.92, 0, 0.92]) {
    field.each(0, 0, 6, (i, dx, dz) => {
      field.heights[i] = 5 + slope * dx + 0.26 * dz
    })
    for (const kind of ['laurel', 'outcrop', 'coalpile'] as const) {
      for (const seed of [1, 2]) {
        const mesh = close(kind, seed, field)
        const matrix = new Matrix4()
        mesh.getMatrixAt(0, matrix)
        const { position: p, uv } = mesh.geometry.attributes
        const world = new Vector3()
        let low = Infinity,
          high = -Infinity,
          leaf = Infinity
        for (let i = 0; i < p.count; i++) {
          world.fromBufferAttribute(p, i).applyMatrix4(matrix)
          const above = world.y - field.at(world.x, world.z)
          high = Math.max(high, above)
          low = Math.min(low, above)
          if (kind === 'laurel' && uv.getX(i) < 0.75) leaf = Math.min(leaf, above)
          if (p.getY(i) < -0.2) assert.ok(above < 0, kind)
        }
        assert.ok(low < -0.1 && high > 1, kind)
        if (kind === 'laurel') assert.ok(leaf <= 0.05)
      }
    }
  }
  const layout = structuredClone(board)
  placePiece(layout, ground, graph, { kind: 'camphouse', x: 0, z: 0 })
  assert.equal(placePiece(layout, ground, graph, { kind: 'coalpile', x: 0, z: 0 }).lift, 0)
})

test('2,500 trees stay instanced under the phone ceiling including a full shadow pass', () => {
  const mix = [
    'maple',
    'oak',
    'poplar',
    'maple',
    'oak',
    'poplar',
    'pine',
    'birch',
    'maple',
    'pine',
  ] as const
  const pieces = Array.from({ length: 2500 }, (_, i) =>
    piece(mix[i % mix.length], i, ((i % 50) - 25) * 4, (Math.floor(i / 50) - 25) * 4),
  )
  const lod = woodland(ground, pieces, maps, atlas)
  for (const distance of [8, 55, 162, 750, 6]) {
    const meshes = view(lod, 0, 12, distance)
    let count = 0,
      triangles = 0
    for (const mesh of meshes) {
      count += mesh.count
      triangles += ((mesh.geometry.index?.count ?? 0) / 3) * mesh.count
      assert.ok(mesh.castShadow && mesh.receiveShadow)
    }
    assert.equal(count, 2500)
    assert.ok(meshes.length <= 16)
    assert.ok(triangles > 0 && triangles * 2 <= 150000)
    if (distance < 10) assert.ok(meshes.some((m) => m.name.endsWith('-near')))
    if (distance > 700) assert.ok(meshes.every((m) => m.name.endsWith('-far')))
  }
})

test('a thicket in the foreground keeps its detail when trees behind it use up the budget', () => {
  // Some 200 trees packed 10 to 30 m ahead want more than the 65,000 triangles. Each fills more of
  // the picture than the laurel 6 m from the camera, which still gets its near model.
  const trees: Placement[] = []
  for (let x = -18; x <= 18; x += 1.5)
    for (let z = 0; z <= 20; z += 1.5)
      if (Math.abs(x) < 4 + (30 - z) * 0.5)
        trees.push(piece(['oak', 'maple', 'poplar'][trees.length % 3] as Kind, trees.length, x, z))
  assert.ok(trees.length > 200)
  const laurel = piece('laurel', 9001, 0, 34)
  // A wide stroke levels the whole scene, so the camera stands 2 m above the laurel's ground.
  const level = new Field(
    { ...board, strokes: [{ x: 0, z: 20, radius: 200, target: 5, delta: 0 }] },
    graph,
  )
  const lod = woodland(level, [...trees, laurel], maps, atlas)
  const camera = new PerspectiveCamera(40, 1.6, 0.2, 1550)
  camera.position.set(0, 7, 40)
  camera.lookAt(0, 6, 0)
  camera.updateMatrixWorld()
  lod.update(camera)
  const meshes = lod.children.filter(
    (mesh): mesh is InstancedMesh => mesh.visible && mesh instanceof InstancedMesh,
  )
  const count = (pattern: RegExp) =>
    meshes.filter((m) => pattern.test(m.name)).reduce((n, m) => n + m.count, 0)
  let triangles = 0
  for (const mesh of meshes) triangles += ((mesh.geometry.index?.count ?? 0) / 3) * mesh.count
  assert.ok(triangles <= 65000, `${triangles} triangles`)
  // The budget ran out: some trees in the picture fall back from their near model.
  assert.ok(count(/^(oak|maple|poplar)-near$/) > 0)
  assert.ok(count(/^(oak|maple|poplar)-(middle|far)$/) > 0)
  assert.equal(count(/^(laurel|rhododendron)-near$/), 1)
})
