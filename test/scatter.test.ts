import assert from 'node:assert/strict'
import test from 'node:test'
import {
  BufferAttribute,
  BufferGeometry,
  Group,
  InstancedMesh,
  type InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Vector3,
} from 'three'
import { release } from '../src/view/parts.ts'
import { Heap, pack, Scatter, type Scattering } from '../src/view/scatter.ts'
import { ScatterBatch } from '../src/view/scatter-batch.ts'

/** A triangle standing in for a model: enough to follow where its vertices go. */
function triangle(name: string, size?: [number, number, number]) {
  const geometry = new BufferGeometry()
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([0, 0, 0, 2, 0, 0, 0, 1, -4]), 3),
  )
  geometry.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0.6, 0.8, 0]), 3),
  )
  geometry.setAttribute(
    'color',
    new BufferAttribute(new Float32Array([1, 0.5, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0.5]), 4),
  )
  geometry.setIndex([0, 1, 2])
  const mesh = new Mesh(geometry)
  mesh.name = name
  if (size) mesh.userData.size = size
  return mesh
}
const levels = (name: string) => ['', '_Mid', '_Far'].map((s) => triangle(name + s))

const at = new Vector3()
const none = new Quaternion()
const one = new Vector3(1, 1, 1)
const down = new Vector3(0, -2, 0)

function field(over: Partial<Scattering>, spots: [number, number][], reach = 100) {
  const calls: string[] = []
  const scatter = new Scatter('Test', {
    kit: pack(levels('Tuft')),
    material: new MeshBasicMaterial(),
    cell: 10,
    reach,
    near: [10, 30],
    room: [4, 4, 40],
    shadows: 1,
    lay(x: number, z: number, size: number, heap: Heap) {
      calls.push(`${x},${z}`)
      for (const [px, pz] of spots)
        if (px >= x && px < x + size && pz >= z && pz < z + size)
          heap.put(0, at.set(px, 0, pz), none, one, reach, down)
    },
    ...over,
  })
  return { scatter, calls }
}

/** A camera at the normal lens, looking along -z from the origin. */
function camera(x = 0, z = 0, yaw = 0) {
  const c = new PerspectiveCamera(40, 1.6, 0.1, 1000)
  c.position.set(x, 0, z)
  c.rotation.y = yaw
  c.updateMatrixWorld()
  return c
}
const drawn = (scatter: Scatter) =>
  (scatter.children as InstancedMesh[]).map((m) => (m.visible ? m.count : 0))
/** Where the first instance of a level stands. */
function first(scatter: Scatter, level: number) {
  const m = (scatter.children[level] as InstancedMesh)
    .instanceMatrix as unknown as InterleavedBufferAttribute
  const from = m.data.array as Float32Array
  return Array.from(from.slice(m.offset + 12, m.offset + 15))
}

test('a kit packs every level of every model into shared buffers, and stores a ledge one unit each way', () => {
  const kit = pack([...levels('Fern'), triangle('Ledge', [2, 1, 4])])
  assert.deepEqual(
    kit.models.map((m) => [m.name, m.levels.length]),
    [
      ['Fern', 3],
      ['Ledge', 1],
    ],
  )
  assert.equal(kit.position.length, 12 * 3)
  assert.deepEqual(kit.models[1].levels, [{ start: 9, count: 3 }])
  assert.deepEqual(Array.from(kit.index.slice(9)), [9, 10, 11])
  // The far corner of the ledge ends at one unit across, up and back.
  assert.deepEqual(Array.from(kit.position.slice(27)), [0, 0, 0, 1, 0, 0, 0, 1, -1])
  // Its slanted normal is squashed the other way, so stretching it back restores it.
  const n = Array.from(kit.normal.slice(44, 47)).map((v) => v / 127)
  const back = new Vector3(n[0] / 2, n[1] / 1, n[2] / 4).normalize()
  assert.ok(back.distanceTo(new Vector3(0.6, 0.8, 0)) < 0.02)
  assert.equal(kit.color[47], 128, 'the fourth channel is kept')
})

test('only what is in the picture is laid out, each at the level its distance deserves', () => {
  const { scatter, calls } = field({}, [
    [0, -5],
    [0, -20],
    [2, -60],
    [0, -98],
    [0, 40],
  ])
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [1, 1, 2])
  assert.deepEqual(first(scatter, 1), [0, 0, -20])
  assert.ok(calls.every((c) => Math.hypot(...c.split(',').map(Number)) < 125))
  // Near its reach a thing sinks away, so nothing pops.
  const [, y, z] = first(scatter, 2)
  assert.equal(z, -98)
  assert.ok(y < -1.7 && y > -2, `${y}`)
})

test('compact draws retain every selected vertex transform and shadow classification', () => {
  const { scatter } = field({ compact: true }, [
    [0, -5],
    [0, -20],
    [2, -60],
    [0, 40],
  ])
  scatter.update(camera())
  const [near, middle, far, cast, rest] = scatter.children as InstancedMesh[]
  assert.deepEqual([near.count, middle.count, far.count, cast.count, rest.count], [0, 0, 0, 1, 1])
  assert.equal(cast.castShadow, true)
  assert.equal(rest.castShadow, false)
  assert.deepEqual(cast.geometry.drawRange, { start: 0, count: 3 })
  assert.deepEqual(rest.geometry.drawRange, { start: 3, count: 6 })
  const { array: matrices } = cast.geometry.getAttribute('instanceMatrix')
  for (const [form, x, z] of [
    [0, 0, -5],
    [3, 0, -20],
    [6, 2, -60],
  ]) {
    for (let i = form; i < form + 3; i++) {
      assert.equal(matrices[16 * i + 12], x)
      assert.equal(matrices[16 * i + 14], z)
    }
  }
  assert.deepEqual(
    Array.from(cast.geometry.index?.array.slice(0, 9) ?? []),
    [0, 1, 2, 3, 4, 5, 6, 7, 8],
  )
  const mirror = camera()
  mirror.projectionMatrix.elements[2] = 0.1
  scatter.update(mirror)
  assert.equal(cast.geometry.drawRange.count, 3, 'the mirror retains the main selections')
  scatter.update(camera(0, 0, Math.PI))
  assert.equal(cast.visible, false)
  assert.equal(rest.geometry.drawRange.count, 3)
  assert.equal(matrices[14], 40)
})

test('a draw above the batch capacity keeps all its hardware instances', () => {
  const kit = pack([triangle('Small'), triangle('Crowd')])
  const material = new MeshBasicMaterial()
  const batch = new ScatterBatch(material, 0)
  const small = new InstancedMesh(new BufferGeometry(), material, 1)
  small.geometry.setDrawRange(0, 3)
  const crowd = new InstancedMesh(new BufferGeometry(), material, 22_000)
  crowd.geometry.setDrawRange(3, 3)
  batch.add(small, kit, 0)
  batch.add(crowd, kit, 16)
  batch.draw(kit, new Float32Array(16))
  assert.equal(small.visible, false)
  assert.equal(crowd.visible, true)
  assert.equal(crowd.count, 22_000)
  assert.equal(batch.meshes[1].geometry.drawRange.count, 3)
})

test('a small move keeps the picture and a turn or a long lens lays it out again', () => {
  const { scatter, calls } = field(
    {},
    [
      [0, -20],
      [0, 40],
      [0, -140],
    ],
    100,
  )
  scatter.update(camera())
  const known = calls.length
  scatter.update(camera(1, 0, 0.02))
  assert.equal(calls.length, known)
  assert.deepEqual(drawn(scatter), [0, 1, 0])
  scatter.update(camera(0, 0, Math.PI))
  assert.deepEqual(first(scatter, 2), [0, 0, 40])
  assert.equal(new Set(calls).size, calls.length, 'a cell is worked out once')
  // Through a long lens what is far off fills the picture, so it keeps its detail.
  const long = camera()
  long.fov = 13
  long.updateProjectionMatrix()
  scatter.update(long)
  assert.deepEqual(drawn(scatter), [1, 0, 1])
})

test('a full level passes the rest down, and nothing overflows its room', () => {
  const crowd = Array.from({ length: 60 }, (_, i): [number, number] => [
    (i % 6) * 0.4 - 1,
    -4 - i * 0.05,
  ])
  const { scatter } = field({}, crowd)
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [4, 4, 40])
})

test('a model may have more room than the rest of its kit', () => {
  const crowd = Array.from({ length: 60 }, (_, i): [number, number] => [(i % 6) - 2.5, -40 - i / 9])
  const { scatter } = field({ room: [2, 2, 2], rooms: { Tuft: [2, 2, 50] } }, crowd)
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [0, 0, 50])
  const bare = field({ room: [2, 2, 2], rooms: { Fern: [2, 2, 50] } }, crowd).scatter
  bare.update(camera())
  assert.deepEqual(drawn(bare), [0, 0, 2])
})

test('a patch laid on a slope follows it with its roots while its blades stand upright', () => {
  const heap = new Heap()
  const turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7)
  heap.put(0, at.set(3, 5, -2), turn, new Vector3(1.2, 0.8, 1.2), 10, down, 1, 1, {
    x: 0.5,
    z: -0.25,
  })
  const lie = new Matrix4().fromArray(heap.values)
  for (const [x, z] of [
    [1, 0],
    [0, 1],
    [-0.4, 0.6],
  ]) {
    const root = new Vector3(x, 0, z).applyMatrix4(lie)
    assert.ok(Math.abs(root.y - 5 - 0.5 * (root.x - 3) + 0.25 * (root.z + 2)) < 1e-9)
    const tip = new Vector3(x, 1, z).applyMatrix4(lie)
    assert.ok(tip.sub(root).distanceTo(new Vector3(0, 0.8, 0)) < 1e-9)
  }
})

test('the river mirror neither lays things out nor shows what is too dull to reflect', () => {
  const { scatter, calls } = field({ dull: true }, [[0, -20]])
  scatter.update(camera())
  const known = calls.length
  const mirror = camera(50, 50)
  mirror.projectionMatrix.elements[6] = 0.3
  scatter.update(mirror)
  assert.equal(calls.length, known)
  assert.deepEqual(drawn(scatter), [0, 0, 0])
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [0, 1, 0])
})

test('a cut lays out its own picture at once and leaves the ground behind it for idle frames', () => {
  const { scatter, calls } = field({ height: () => 0 }, [
    [0, -20],
    [0, 60],
  ])
  const view = camera()
  scatter.update(view)
  assert.deepEqual(drawn(scatter), [0, 1, 0])
  const first = calls.length
  assert.ok(first < 150, `${first} cells for one picture`)
  const place = (c: string) => c.split(',').map(Number)
  assert.ok(
    calls.every((c) => place(c)[1] < 60),
    'none far behind the camera',
  )
  // With nothing else to do, one more cell is worked out for every frame, until all are known.
  scatter.update(view)
  assert.equal(calls.length, first + 1)
  for (let i = 0; i < 400; i++) scatter.update(view)
  const all = calls.length
  assert.ok(all > 300 && calls.some((c) => place(c)[1] > 60))
  assert.equal(new Set(calls).size, all)
  scatter.update(camera(0, 0, Math.PI))
  assert.deepEqual(drawn(scatter), [0, 0, 1])
  assert.equal(calls.length, all, 'turning round needs nothing new')
})

test('while the camera travels, new cells come a few at a time, and none is forgotten', () => {
  const spots = Array.from({ length: 40 }, (_, i): [number, number] => [0.5, -5 - i * 10])
  const { scatter, calls } = field({ height: () => 0 }, spots)
  scatter.update(camera())
  for (let i = 0; i < 400; i++) scatter.update(camera())
  let known = calls.length
  for (let step = 1; step <= 12; step++) {
    scatter.update(camera(0, -4 * step))
    assert.ok(calls.length <= known + 3, `${calls.length - known} at once`)
    known = calls.length
  }
  const still = camera(0, -48)
  for (let i = 0; i < 60; i++) scatter.update(still)
  const { scatter: fresh } = field({ height: () => 0 }, spots)
  fresh.update(still)
  assert.deepEqual(drawn(scatter), drawn(fresh))
})

test('everything is laid afresh when the ground has changed', () => {
  let stamp = 0
  const spots: [number, number][] = [[0, -20]]
  const { scatter } = field({ stamp: () => stamp }, spots)
  scatter.update(camera())
  spots.push([1, -22])
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [0, 1, 0])
  stamp++
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [0, 2, 0])
})

test('smaller things are worked out only within their own short reach', () => {
  const close: string[] = []
  const { scatter } = field(
    {
      close: {
        reach: 15,
        lay(x, z, _size, heap) {
          close.push(`${x},${z}`)
          if (x === 0 && z === -10) heap.put(0, at.set(1, 0, -6), none, one, 15, down)
        },
      },
    },
    [[0, -60]],
  )
  scatter.update(camera())
  assert.deepEqual(drawn(scatter), [1, 0, 1])
  assert.ok(close.length > 0 && close.length <= 16)
})

test('a table that leaves takes its scatter with it', () => {
  const { scatter } = field({}, [[0, -5]])
  scatter.update(camera())
  const gone: string[] = []
  for (const mesh of scatter.children as InstancedMesh[]) {
    mesh.addEventListener('dispose', () => gone.push(mesh.name))
    mesh.geometry.addEventListener('dispose', () => gone.push(`${mesh.name} geometry`))
  }
  const table = new Group().add(scatter)
  release(table)
  const names = ['Tuft', 'Tuft_Mid', 'Tuft_Far']
  assert.deepEqual(gone.sort(), [...names, ...names.map((n) => `${n} geometry`)].sort())
})
