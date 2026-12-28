import assert from 'node:assert/strict'
import test from 'node:test'
import { type BufferGeometry, type InstancedMesh, Mesh, PerspectiveCamera } from 'three'
import { RailGraph } from '../src/rail/index.ts'
import { Bedrock, rockface } from '../src/view/bedrock.ts'
import { cut, distant, Ground, SLACK, STEPS, TILE } from '../src/view/distant.ts'
import { topography } from '../src/view/landscape.ts'
import { Riverbed } from '../src/view/riverbed.ts'
import { Ways } from '../src/view/ways.ts'
import { Field } from '../src/world/field.ts'
import { laurelgap } from '../src/world/laurelgap.ts'
import { emptyLayout } from '../src/world/lichtensee.ts'
import type { Landscape } from '../src/world/types.ts'
import { kitOf } from './fixtures/kits.ts'

const layout = laurelgap()
const graph = new RailGraph(layout.network)
const field = new Field(layout, graph)
const { heights, stride } = field
const { width, depth } = layout
const earth = topography(field, {} as never)
const grid = earth.surface.geometry as BufferGeometry
const full = grid.index?.array as ArrayLike<number>
const holes = new Uint8Array(heights.length).fill(1)
for (let i = 0; i < full.length; i++) {
  // A cell that is not a hole has a triangle with a point at each of its corners.
  const t = i - (i % 3)
  const k = Math.min(full[t], full[t + 1], full[t + 2])
  const x = Math.min(full[t] % stride, full[t + 1] % stride, full[t + 2] % stride)
  holes[Math.floor(k / stride) * stride + x] = 0
}
for (let k = 0; k < holes.length; k++) if (k % stride === width || k >= depth * stride) holes[k] = 0
const far = distant(field, grid.attributes.normal.array, holes)
const place = (k: number) => [k % stride, Math.floor(k / stride)]
/** Twice the area of a triangle, seen from above. Positive the way the full grid winds. */
function area(a: number, b: number, c: number) {
  const [ax, az] = place(a),
    [bx, bz] = place(b),
    [cx, cz] = place(c)
  return (bz - az) * (cx - ax) - (bx - ax) * (cz - az)
}

/** Check that triangles cover the board once, with every point of the rim and the tunnel mouths. */
function whole(far: ArrayLike<number>) {
  let covered = 0
  const edges = new Map<number, number>()
  for (let i = 0; i < far.length; i += 3) {
    const t = [far[i], far[i + 1], far[i + 2]]
    const size = area(t[0], t[1], t[2])
    assert.ok(size > 0, `triangle ${i / 3} faces the wrong way or has no area`)
    covered += size / 2
    for (let e = 0; e < 3; e++) {
      const key = t[e] * heights.length + t[(e + 1) % 3]
      assert.ok(!edges.has(key), 'two triangles lie on the same side of an edge')
      edges.set(key, 1)
    }
  }
  assert.equal(covered, width * depth - holes.reduce((n, h) => n + h, 0))
  // An edge with nothing on its other side lies on the rim or round a tunnel mouth.
  const mouth = (k: number) =>
    [0, 1, stride, stride + 1].some((d) => holes[k - d]) || holes[k - stride] || holes[k - 1]
  for (const key of edges.keys()) {
    const a = Math.floor(key / heights.length),
      b = key % heights.length
    if (edges.has(b * heights.length + a)) continue
    const [ax, az] = place(a),
      [bx, bz] = place(b)
    const rim = (ax === bx && (ax === 0 || ax === width)) || (az === bz && (az === 0 || az === depth))
    assert.ok(rim || (mouth(a) && mouth(b)), `the ground is torn at ${ax}, ${az}`)
    assert.equal(Math.abs(ax - bx) + Math.abs(az - bz), 1, 'the rim keeps every metre')
  }
}

test('the far view covers the board with no gap, no overlap and the same tunnel mouths', () => {
  assert.ok(holes.some(Boolean), 'the board has tunnel mouths')
  whole(far)
})

test('the far view stays within a pixel of the land, and closer beside tracks and buildings', () => {
  let worst = 0,
    beside = 0
  for (let i = 0; i < far.length; i += 3) {
    const [a, b, c] = [far[i], far[i + 1], far[i + 2]]
    const whole = area(a, b, c)
    const spots = [a, b, c].map(place)
    const [x0, x1] = [Math.min(...spots.map((s) => s[0])), Math.max(...spots.map((s) => s[0]))]
    const [z0, z1] = [Math.min(...spots.map((s) => s[1])), Math.max(...spots.map((s) => s[1]))]
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const k = z * stride + x
        const u = area(k, b, c) / whole,
          v = area(a, k, c) / whole,
          w = 1 - u - v
        if (Math.min(u, v, w) < -1e-9) continue
        const off = Math.abs(heights[a] * u + heights[b] * v + heights[c] * w - heights[k])
        worst = Math.max(worst, off)
        if (field.rail[k] < 9 || field.site[k] > 0.05) beside = Math.max(beside, off)
      }
  }
  // Half a metre is one pixel at the distance where the far view takes over.
  assert.ok(worst < 0.5 && worst > SLACK.close, `off by ${worst} m`)
  assert.ok(beside < 0.12, `off by ${beside} m beside a track or a building`)
  assert.ok(far.length < full.length * 0.45, `${far.length / 3} triangles`)
})

test('the board changes to its far view only for a camera that stands well back', () => {
  const land = earth.group.children.find((c) => c instanceof Ground) as Ground
  const camera = new PerspectiveCamera(46, 1.9)
  const see = (x: number, y: number, z: number, fov = 46) => {
    camera.fov = fov
    camera.updateProjectionMatrix()
    camera.position.set(x, y, z)
    land.update(camera)
    return land.children.filter((c) => c.visible) as Mesh[]
  }
  const [pieced, ...others] = see(-73, 42, 145)
  assert.equal(others.length, 0)
  assert.notEqual(pieced, earth.surface, 'the full grid stays for the pointer alone')
  assert.equal(land.children.length, 2, 'no far view is built until a camera stands back')
  const [back, ...rest] = see(20, 580, 342)
  assert.equal(rest.length, 0)
  assert.notEqual(back, earth.surface)
  assert.equal(back.geometry.index?.count, far.length)
  // The same points and the same soil. Only the list of triangles is new.
  for (const [name, map] of Object.entries(grid.attributes))
    assert.equal(back.geometry.getAttribute(name), map)
  assert.equal(back.material, earth.surface.material)
  assert.ok(back.castShadow && back.receiveShadow)
  assert.equal(back.onBeforeRender, earth.surface.onBeforeRender)
  // A long lens brings the tiles back from the same spot.
  assert.deepEqual(see(20, 580, 342, 12), [pieced])
  assert.equal(see(20, 580, 342)[0], back, 'it is built once')
  assert.deepEqual(see(-73, 42, 145), [pieced])
})

test('tiles of any detail meet without a tear, and the ground near the camera keeps every metre', () => {
  const land = new Ground(new Mesh(grid, earth.surface.material), field, holes)
  const camera = new PerspectiveCamera(40, 1.9)
  const drawn = (x: number, y: number, z: number) => {
    camera.position.set(x, y, z)
    land.update(camera)
    const { geometry } = land.children.find((c) => c.visible) as Mesh<BufferGeometry>
    return geometry.index?.array.slice(0, geometry.drawRange.count) as Uint32Array
  }
  for (const [x, y, z] of [
    [-73, 42, 145],
    [200, 60, -100],
    [0, 25, 0],
  ]) {
    const faces = drawn(x, y, z)
    whole(faces)
    assert.ok(faces.length < full.length * 0.72, `${faces.length / 3} triangles`)
    const kept = new Set<string>()
    for (let i = 0; i < faces.length; i += 3)
      if (area(faces[i], faces[i + 1], faces[i + 2]) === 1)
        kept.add([...faces.slice(i, i + 3)].sort((a, b) => a - b).join())
    for (let i = 0; i < full.length; i += 3) {
      const t = [full[i], full[i + 1], full[i + 2]]
      const near = t.every((k) => {
        const [i, j] = place(k)
        return Math.hypot(i - width / 2 - x, heights[k] - y, j - depth / 2 - z) < STEPS[1].from
      })
      if (near) assert.ok(kept.has(t.sort((a, b) => a - b).join()), 'a metre near the camera is gone')
    }
  }
  // It is chosen again only after the camera has travelled some way.
  const index = (land.children.find((c) => c.visible) as Mesh<BufferGeometry>).geometry.index
  const { version } = index as { version: number }
  drawn(2, 25, 1)
  assert.equal(index?.version, version)
  drawn(20, 25, 1)
  assert.equal(index?.version, version + 1)
})

test('each list of triangles covers the board tile by tile', () => {
  for (const { limits } of STEPS) {
    const { faces, starts } = cut(field, grid.attributes.normal.array, holes, limits, TILE)
    whole(faces)
    assert.equal(starts.length, Math.ceil(width / TILE) * Math.ceil(depth / TILE) + 1)
    if (!limits) assert.equal(faces.length, full.length)
  }
})

test('costly soil is drawn after whatever may hide it, on Appalachian land alone', async () => {
  const back = earth.group.children.find((c) => c instanceof Ground)?.children.at(-1) as Mesh
  const ways = new Ways(field, graph)
  const stones = rockface(
    new Bedrock(field, ways),
    new Riverbed(field, ways),
    await kitOf('rock'),
    earth.laid as never,
  )
  const orders = new Set((stones.children as InstancedMesh[]).map((m) => m.renderOrder))
  assert.deepEqual([...orders], [1])
  assert.deepEqual([earth.surface.renderOrder, back.renderOrder], [2, 2])
  for (const land of ['alpine', 'winter', 'plain'] satisfies Landscape[]) {
    const board = { ...emptyLayout('Test'), land, width: 40, depth: 30 }
    const other = topography(new Field(board, new RailGraph(board.network)), {} as never)
    assert.equal(other.surface.parent, other.group)
    assert.equal(other.surface.renderOrder, 0)
    other.group.traverse((o) => assert.ok(!(o instanceof Ground)))
    assert.ok(other.group.children.every((c) => !(c instanceof Mesh) || c.renderOrder === 0))
  }
})
