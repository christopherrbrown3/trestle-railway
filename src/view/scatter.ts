import {
  BufferAttribute,
  BufferGeometry,
  type Camera,
  Frustum,
  InstancedBufferAttribute,
  InstancedMesh,
  InterleavedBufferAttribute,
  LOD,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  Sphere,
  Vector3,
} from 'three'
import { gltf } from '../stock/loader.ts'
import { clamp, hypot, max, min } from '../world/math.ts'
import { ScatterBatch } from './scatter-batch.ts'

// Rock, rubble and ground plants: tens of thousands of small models that matter only near the
// camera. They come from Blender as kits (tools/scenery). A kit is packed into one vertex and
// one index buffer, and what is in the picture into one instance buffer, so a whole kit costs a
// handful of GL objects. What lies where is worked out cell by cell as the camera comes near.

/** One model of a kit and the triangles it takes in the shared index, nearest level first. */
export type Model = {
  name: string
  /** Width, height and depth in metres as modelled. A ledge is stored one unit each way. */
  size: Vector3
  levels: { start: number; count: number }[]
}
export type Kit = {
  models: Model[]
  position: Float32Array
  normal: Int8Array
  color: Uint8Array
  index: Uint16Array | Uint32Array
}

const { ceil, floor } = Math
const LEVELS = ['', '_Mid', '_Far']

/** Pack the meshes of a loaded kit together. A mesh named `Fern_Mid` is the second level of `Fern`. */
export function pack(meshes: Mesh[]): Kit {
  const count = meshes.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0)
  const faces = meshes.reduce((n, m) => n + (m.geometry.index?.count ?? 0), 0)
  const kit: Kit = {
    models: [],
    position: new Float32Array(count * 3),
    normal: new Int8Array(count * 4),
    color: new Uint8Array(count * 4),
    index: count > 65535 ? new Uint32Array(faces) : new Uint16Array(faces),
  }
  const found = new Map<string, Mesh>(meshes.map((m) => [m.name, m]))
  let vertex = 0,
    face = 0
  for (const { name } of meshes) {
    if (/_(Mid|Far)$/.test(name)) continue
    const model: Model = { name, size: new Vector3(1, 1, 1), levels: [] }
    for (const suffix of LEVELS) {
      const mesh = found.get(name + suffix)
      if (!mesh?.geometry.index) continue
      const { position, normal, color } = mesh.geometry.attributes
      const { index } = mesh.geometry
      const size = mesh.userData.size as number[] | undefined
      if (size) model.size.fromArray(size)
      const [w, h, d] = size ?? [1, 1, 1]
      model.levels.push({ start: face, count: index.count })
      for (let i = 0; i < index.count; i++) kit.index[face++] = vertex + index.getX(i)
      for (let i = 0; i < position.count; i++, vertex++) {
        kit.position.set(
          [position.getX(i) / w, position.getY(i) / h, position.getZ(i) / d],
          vertex * 3,
        )
        // A stretched model needs its normals squashed the other way. The renderer puts them
        // right again when an instance stretches it back.
        const n = [normal.getX(i) * w, normal.getY(i) * h, normal.getZ(i) * d]
        const long = hypot(...n) || 1
        for (let k = 0; k < 3; k++) kit.normal[vertex * 4 + k] = Math.round((n[k] / long) * 127)
        for (let k = 0; k < min(4, color.itemSize); k++)
          kit.color[vertex * 4 + k] = Math.round(color.getComponent(i, k) * 255)
      }
    }
    kit.models.push(model)
  }
  return kit
}

const kits = new Map<string, Promise<Kit>>()
/** Fetch a kit once. One that failed is tried again by the next table that wants it. */
export function loadKit(name: string) {
  let kit = kits.get(name)
  if (!kit) {
    kit = gltf.loadAsync(`${import.meta.env.BASE_URL}scenery/${name}.glb`).then(({ scene }) => {
      const meshes: Mesh[] = []
      scene.traverse((o) => {
        if (o instanceof Mesh) meshes.push(o)
      })
      return pack(meshes)
    })
    kit.catch(() => kits.delete(name))
    kits.set(name, kit)
  }
  return kit
}

/** Matrix, model, reach, the way it sinks out of sight, its size and how long it keeps detail. */
const STRIDE = 23
/** What lies in one cell. */
export class Heap {
  readonly values: number[] = []
  private readonly matrix = new Matrix4()
  /**
   * Lay a model down. It shows within `reach` metres through the normal lens and leaves by
   * sliding along `sink`, a rock into its hill or a plant into the soil, so nothing pops.
   * `size` is how far it reaches from where it stands. `fine` stretches the distance to which it
   * keeps each level, for something that stands out more than the rest of its kit. `fall` is how
   * much the ground rises for each metre along x and z: a patch of grass follows it with its
   * roots, while every blade still grows straight up.
   */
  put(
    model: number,
    at: Vector3,
    turn: Quaternion,
    scale: Vector3,
    reach: number,
    sink: Vector3,
    size = scale.length(),
    fine = 1,
    fall?: { x: number; z: number },
  ) {
    const e = this.matrix.compose(at, turn, scale).elements
    if (fall) for (const k of [0, 8]) e[k + 1] += fall.x * e[k] + fall.z * e[k + 2]
    this.values.push(...e)
    this.values.push(model, reach, sink.x, sink.y, sink.z, size, fine)
  }
  get count() {
    return this.values.length / STRIDE
  }
}

export type Scattering = {
  kit: Kit
  material: Material
  /** Metres along each side of a cell. */
  cell: number
  /** The farthest reach of anything here. It may be Infinity where `cells` are listed. */
  reach: number
  /** The only cells that hold anything, for what stands in a few places and shows from anywhere. */
  cells?: readonly (readonly [i: number, j: number])[]
  /** How far each level is good for, but the last. */
  near: number[]
  /** Room for this many of one model at each level. Extra ones fall back a level. */
  room: number[]
  /** Room of their own for the models that need more than the rest. */
  rooms?: Record<string, number[]>
  /** Levels finer than this one cast shadows. */
  shadows: number
  /** Collapse small model and LOD draws into bounded batches. */
  compact?: boolean
  /** Things with a higher number are drawn later. A costly surface comes after what hides it. */
  order?: number
  /** Leave it out of reflections in the river. */
  dull?: boolean
  /** Everything in the cell whose corner lies at `x`, `z`. */
  lay: Lay
  /** The height of the ground, which tells whether a cell is in the picture before it is laid. */
  height?: (x: number, z: number) => number
  /** Smaller things that are only worth working out for cells within their own short reach. */
  close?: { reach: number; lay: Lay }
  /** Changes whenever everything has to be laid afresh. */
  stamp?: () => number
}
type Lay = (x: number, z: number, size: number, heap: Heap) => void

type Cell = { bounds: Sphere; values: Float32Array }
type Ring = Map<string, Cell | undefined>
type Slot = { mesh: InstancedMesh; start: number; room: number }

/** The lens a reach is given for: 40 degrees from the bottom to the top of the picture. */
const LENS = 1 / Math.tan((20 * Math.PI) / 180)
/** How far the camera may travel or turn before the picture is laid out again. */
const PACE = 2.5
const TURN = 0.05
/**
 * How many cells may be worked out for one picture while the camera only travels or turns. What
 * comes into reach has sunk out of sight at first, so it can wait a frame or two. A cut, to a view
 * some way from the last or through another lens, gets all of its picture at once.
 */
const FEW = 3
const CUT = 24

export class Scatter extends LOD {
  readonly style: Scattering
  /** Scales every reach, so a phone draws a smaller circle round the camera. */
  detail = 1
  private readonly rings: Ring[] = [new Map(), new Map()]
  private stamp = 0
  /** How many more cells this picture may work out, and whether it needed more than that. */
  private left = 0
  private late = false
  /** Cells within reach but out of the picture. They are worked out while nothing else is going on. */
  private spare: [ring: number, i: number, j: number][] = []
  private readonly slots: (Slot | undefined)[][]
  private readonly shared: InstancedBufferAttribute
  private readonly batch?: ScatterBatch
  private readonly frustum = new Frustum()
  private readonly clip = new Matrix4()
  private readonly bounds = new Sphere()
  private readonly seen = {
    at: new Vector3(Infinity),
    turn: new Quaternion(),
    focal: 0,
    aspect: 0,
    detail: 0,
  }

  constructor(name: string, style: Scattering) {
    super()
    this.name = name
    this.style = style
    const { kit, material, shadows } = style
    if (style.compact) this.batch = new ScatterBatch(material, style.order ?? 0)
    const roomOf = (model: Model) => style.rooms?.[model.name] ?? style.room
    // Views of the kit's arrays: every table uploads its own copy and lets it go with the table.
    const position = new BufferAttribute(kit.position, 3)
    const normal = new BufferAttribute(kit.normal, 4, true)
    const color = new BufferAttribute(kit.color, 4, true)
    const index = new BufferAttribute(kit.index, 1)
    const total = kit.models.reduce(
      (n, m) => n + m.levels.reduce((k, _, i) => k + (roomOf(m)[i] ?? 0), 0),
      0,
    )
    this.shared = new InstancedBufferAttribute(new Float32Array(total * 16), 16)
    let start = 0
    this.slots = kit.models.map((model) =>
      model.levels.map((level, i) => {
        const room = roomOf(model)[i]
        if (!room) return undefined
        const geometry = new BufferGeometry()
        geometry.setAttribute('position', position)
        geometry.setAttribute('normal', normal)
        geometry.setAttribute('color', color)
        geometry.setIndex(index)
        geometry.setDrawRange(level.start, level.count)
        // Nothing asks where a slot is: the cells are culled, never the batch.
        geometry.boundingSphere = new Sphere(new Vector3(), Infinity)
        const mesh = new InstancedMesh(geometry, material, 0)
        // The renderer frees the shared rows with the first of these meshes to go. A view of them
        // holds nothing of its own, but a mesh asks its matrices to go too.
        const rows = new InterleavedBufferAttribute(this.shared as never, 16, start * 16)
        mesh.instanceMatrix = Object.assign(rows, { dispose() {} }) as never
        mesh.name = model.name + LEVELS[i]
        mesh.frustumCulled = false
        mesh.visible = false
        mesh.castShadow = i < shadows
        mesh.receiveShadow = true
        mesh.renderOrder = style.order ?? 0
        mesh.raycast = () => {}
        this.add(mesh)
        const slot = { mesh, start, room }
        this.batch?.add(mesh, kit, start * 16)
        start += room
        return slot
      }),
    )
    if (this.batch) this.add(...this.batch.meshes)
  }

  /** Lay everything out afresh, after the ground or what stands on it has changed. */
  relay() {
    for (const ring of this.rings) ring.clear()
    this.spare = []
    this.seen.focal = 0
  }

  private cell(which: number, i: number, j: number) {
    const { cell, close } = this.style
    const ring = this.rings[which]
    const lay = which && close ? close.lay : this.style.lay
    const key = `${i},${j}`
    const heap = new Heap()
    lay(i * cell, j * cell, cell, heap)
    let made: Cell | undefined
    if (heap.count) {
      const values = Float32Array.from(heap.values)
      let low = Infinity,
        high = -Infinity
      for (let k = 13; k < values.length; k += STRIDE) {
        low = min(low, values[k])
        high = max(high, values[k])
      }
      const middle = new Vector3((i + 0.5) * cell, (low + high) / 2, (j + 0.5) * cell)
      made = { values, bounds: new Sphere(middle, hypot(cell * 0.71, (high - low) / 2) + 2.5) }
    }
    ring.set(key, made)
  }

  override update(camera: Camera) {
    const p = camera.projectionMatrix.elements
    const { seen, style } = this
    // The river's mirror has a slanted near plane. It reflects what the main camera laid out.
    if ((p[2] || p[6]) && seen.focal) {
      if (style.dull) for (const child of this.children) child.visible = false
      return
    }
    if (style.dull)
      for (const child of this.children) child.visible = (child as InstancedMesh).count > 0
    const stamp = style.stamp?.() ?? 0
    if (stamp !== this.stamp) {
      this.stamp = stamp
      this.relay()
    }
    if (
      seen.at.distanceToSquared(camera.position) < PACE * PACE &&
      seen.turn.angleTo(camera.quaternion) < TURN &&
      Math.abs(seen.focal - p[5]) < 0.02 &&
      Math.abs(seen.aspect - p[0]) < 0.02 &&
      seen.detail === this.detail
    ) {
      const next = this.spare.pop()
      if (next) this.cell(...next)
      return
    }
    const cut =
      !seen.focal ||
      seen.at.distanceTo(camera.position) > CUT ||
      Math.abs(p[5] / seen.focal - 1) > 0.25
    this.left = cut ? Infinity : FEW
    this.late = false
    this.spare = []
    seen.at.copy(camera.position)
    seen.turn.copy(camera.quaternion)
    seen.focal = p[5]
    seen.aspect = p[0]
    seen.detail = this.detail
    this.frustum.setFromProjectionMatrix(
      this.clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const zoom = (p[5] / LENS) * this.detail
    const counts = this.slots.map((levels) => levels.map(() => 0))
    this.fill(camera, 0, style.reach, zoom, counts)
    if (style.close) this.fill(camera, 1, style.close.reach, zoom, counts)
    // Come back for the rest with the next picture.
    if (this.late) seen.detail = 0
    this.shared.clearUpdateRanges()
    for (const [m, levels] of this.slots.entries())
      for (const [i, slot] of levels.entries()) {
        if (!slot) continue
        const { mesh } = slot
        mesh.count = counts[m][i]
        mesh.visible = mesh.count > 0
      }
    this.batch?.draw(style.kit, this.shared.array as Float32Array)
    for (const slots of this.slots)
      for (const slot of slots)
        if (slot?.mesh.count) this.shared.addUpdateRange(slot.start * 16, slot.mesh.count * 16)
    if (this.shared.updateRanges.length) this.shared.needsUpdate = true
  }

  /** Add what one ring of cells shows this camera. */
  private fill(camera: Camera, which: number, span: number, zoom: number, counts: number[][]) {
    const { x, y, z } = camera.position
    const { cell: size, near, height } = this.style
    const ring = this.rings[which]
    const far = span * zoom
    const out = this.shared.array as Float32Array
    for (const [i, j] of this.style.cells ?? around(x, z, far, size)) {
      // Skip cells whose nearest corner is out of reach before working them out.
      const dx = max(i * size - x, x - (i + 1) * size, 0),
        dz = max(j * size - z, z - (j + 1) * size, 0)
      if (hypot(dx, dz) > far) continue
      const key = `${i},${j}`
      if (!ring.has(key)) {
        if (height) {
          // A hillside rises by about its width across a cell.
          const cx = (i + 0.5) * size,
            cz = (j + 0.5) * size
          this.bounds.center.set(cx, height(cx, cz), cz)
          this.bounds.radius = 1.6 * size + PACE + hypot(cx - x, cz - z) * TURN
          if (!this.frustum.intersectsSphere(this.bounds)) {
            this.spare.push([which, i, j])
            continue
          }
        }
        if (this.left <= 0) {
          this.late = true
          continue
        }
        this.left--
        this.cell(which, i, j)
      }
      const cell = ring.get(key)
      if (!cell) continue
      const gap = cell.bounds.center.distanceTo(camera.position) - cell.bounds.radius
      if (gap > far) continue
      // A little more than the picture, to last the next few steps.
      this.bounds.copy(cell.bounds)
      this.bounds.radius += PACE + max(0, gap + 2 * cell.bounds.radius) * TURN
      if (!this.frustum.intersectsSphere(this.bounds)) continue
      const { values } = cell
      for (let k = 0; k < values.length; k += STRIDE) {
        const reach = values[k + 17] * zoom
        const d = hypot(values[k + 12] - x, values[k + 13] - y, values[k + 14] - z)
        if (d > reach) continue
        this.bounds.center.set(values[k + 12], values[k + 13], values[k + 14])
        this.bounds.radius = PACE + values[k + 21] + d * TURN
        if (!this.frustum.intersectsSphere(this.bounds)) continue
        const model = values[k + 16]
        const levels = this.slots[model]
        let level = 0
        while (level < near.length && d > near[level] * zoom * values[k + 22]) level++
        level = min(level, levels.length - 1)
        while (level < levels.length && counts[model][level] >= (levels[level]?.room ?? 0)) level++
        const slot = levels[level]
        if (!slot) continue
        const to = (slot.start + counts[model][level]++) * 16
        for (let q = 0; q < 16; q++) out[to + q] = values[k + q]
        const gone = clamp((d / reach - 0.8) / 0.2)
        if (gone > 0) for (let q = 0; q < 3; q++) out[to + 12 + q] += values[k + 18 + q] * gone
      }
    }
  }
}

/** The cells within `far` metres of a spot each way. */
function* around(x: number, z: number, far: number, size: number) {
  for (let j = floor((z - far) / size); j <= floor((z + far) / size); j++)
    for (let i = floor((x - far) / size); i <= floor((x + far) / size); i++) yield [i, j] as const
}

/** One level of a model as a mesh of its own, for what has to know its shape without drawing it. */
export function outline(kit: Kit, model: number, level: number, places: Matrix4[]) {
  const { start, count } = kit.models[model].levels[level]
  const known = new Map<number, number>()
  const points: number[] = [],
    index: number[] = []
  for (let i = start; i < start + count; i++) {
    const v = kit.index[i]
    let k = known.get(v)
    if (k === undefined) {
      k = known.size
      known.set(v, k)
      points.push(...kit.position.subarray(v * 3, v * 3 + 3))
    }
    index.push(k)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(points), 3))
  geometry.setIndex(index)
  const mesh = new InstancedMesh(geometry, undefined, places.length)
  for (const [i, m] of places.entries()) mesh.setMatrixAt(i, m)
  return mesh
}

/** Cells of a board `width` by `depth`, for walking all of it. */
export function* cellsOf(width: number, depth: number, size: number) {
  for (let j = floor(-depth / 2 / size); j < ceil(depth / 2 / size); j++)
    for (let i = floor(-width / 2 / size); i < ceil(width / 2 / size); i++) yield [i * size, j * size]
}
