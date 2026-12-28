import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  type Camera,
  DynamicDrawUsage,
  LOD,
  Mesh,
  Vector3,
} from 'three'
import type { Field } from '../world/field.ts'
import { abs, hypot, max, min } from '../world/math.ts'

// Seen from above the whole board, a metre of ground is two pixels wide, and a graphics card works
// out a pixel again for every triangle that touches it. So the far view draws its own triangles
// over the same points: blocks of four or two metres where the land is smooth, and every metre
// along the tracks, the ways, the buildings, the waterline, the cliffs and the rim of the board.
//
// A camera among the hills sees the same thing past the first few tiles of the ground, so there the
// board is pieced together: every metre near the camera, and wider blocks the farther a tile lies.

/** How far the board has to be for the far view, in metres through a lens of 40 degrees. */
const AFAR = 380
const LENS = 1 / Math.tan((20 * Math.PI) / 180)
/** The widest block, in metres. */
const WIDE = 4
/** How far the ground may be off, in metres: in the open, and beside whatever stands on it. */
export const SLACK = { open: 0.3, close: 0.06 }
/** The sides of a tile, in metres. Tiles keep every point on their edges, so any two of them meet. */
export const TILE = 40
/**
 * What a block may be off by: `open` and `close` as in SLACK, and `turn` and `mark` for the turn of a
 * slope and the edge of a painted way, from 0 to 1.
 */
type Limits = { open: number; close: number; turn: number; mark: number }
const FAR: Limits = { ...SLACK, turn: 0.3, mark: 0.35 }
/** How far off a tile has to be for each list of triangles, in metres through the same lens. */
export const STEPS: { from: number; limits?: Limits }[] = [
  { from: 0 },
  { from: 60, limits: { open: 0.1, close: 0.03, turn: 0.15, mark: 0.2 } },
  { from: 140, limits: FAR },
]
/** How far the camera travels, in metres, before the tiles are chosen again. */
const PACE = 6

/**
 * Every point of a block but its corners: where it lies, then the share of each corner in it with
 * the block split from its first corner, and with the block split across.
 */
function pointsOf(size: number) {
  const points: number[][] = []
  for (let dz = 0; dz <= size; dz++)
    for (let dx = 0; dx <= size; dx++) {
      if (dx % size === 0 && dz % size === 0) continue
      const u = dx / size,
        v = dz / size
      const low = min(u, v),
        side = max(u, v) - low,
        over = u + v - 1
      const along = [1 - low - side, v > u ? side : 0, low, v > u ? 0 : side]
      points.push([dx, dz, ...along, ...(over > 0 ? [0, 1 - u, over, 1 - v] : [-over, v, 0, u])])
    }
  // The middle of a block is off the most, so a block that cannot stay is soon found out.
  const off = ([dx, dz]: number[]) => abs(dx - size / 2) + abs(dz - size / 2)
  return Float64Array.from(points.sort((a, b) => off(a) - off(b)).flat())
}
const POINTS = [pointsOf(2), pointsOf(4)]

/**
 * The triangles of the far view. `normals` belong to the full grid, and `open` marks the cells that
 * are holes by their first corner. Neighbouring blocks share every point on the edge between them,
 * so no light shows through.
 */
export function distant(field: Field, normals: ArrayLike<number>, open: ArrayLike<number>) {
  return cut(field, normals, open, FAR, Infinity).faces
}

/** The triangles tile by tile, and where each tile's begin. Without limits every metre is kept. */
export function cut(
  field: Field,
  normals: ArrayLike<number>,
  open: ArrayLike<number>,
  limits: Limits | undefined,
  tile: number,
) {
  const { heights, rail, road, lane, site, stride } = field
  const { width, depth } = field.layout
  const n = heights.length
  /** How wide a block starts at each point, which way it splits, and where a block has a corner. */
  const block = new Uint8Array(n),
    way = new Uint8Array(n),
    corner = new Uint8Array(n)
  const slack = new Float32Array(n),
    paint = new Float32Array(n)
  for (let k = 0; k < n; k++) {
    const close = rail[k] < 9 || site[k] > 0.05 || lane[k] > 0.05 || abs(heights[k]) < 1.2
    slack[k] = limits ? (close ? limits.close : limits.open) : 0
    paint[k] = road[k] + lane[k] + site[k]
  }
  let along = 0,
    across = 0
  /** How far off a block would be in one of the maps, as a share of what is allowed. */
  function fit(map: ArrayLike<number>, k: number, size: number, step: number, room: number) {
    const A = map[k],
      B = map[k + size * stride * step],
      C = map[k + size * (stride + 1) * step],
      E = map[k + size * step]
    const points = POINTS[size >> 2]
    for (let q = 0; q < points.length; q += 10) {
      const at = k + (points[q + 1] * stride + points[q]) * step
      const here = map[at],
        limit = room || slack[at]
      const one = A * points[q + 2] + B * points[q + 3] + C * points[q + 4] + E * points[q + 5] - here
      const two = A * points[q + 6] + B * points[q + 7] + C * points[q + 8] + E * points[q + 9] - here
      along = max(along, abs(one) / limit)
      across = max(across, abs(two) / limit)
      if (along > 1 && across > 1) return false
    }
    return true
  }
  /** Which way to split a block: 1 from its first corner, 2 across, 0 if neither fits the land. */
  function split(k: number, size: number) {
    if (!limits) return 0
    const { turn, mark } = limits
    along = across = 0
    const fits =
      fit(heights, k, size, 1, 0) &&
      fit(normals, k * 3, size, 3, turn) &&
      fit(normals, k * 3 + 1, size, 3, turn) &&
      fit(normals, k * 3 + 2, size, 3, turn) &&
      fit(paint, k, size, 1, mark)
    return fits ? (along <= across ? 1 : 2) : 0
  }
  function lay(i: number, j: number, size: number) {
    if (i >= width || j >= depth) return
    const k = j * stride + i
    if (size === 1) way[k] = (i + j) % 2 ? 1 : 2
    else {
      let whole = i > 0 && j > 0 && i + size < width && j + size < depth
      for (let q = 0; whole && q < size; q++)
        for (let p = 0; whole && p < size; p++) whole = !open[k + q * stride + p]
      way[k] = whole ? split(k, size) : 0
      if (!way[k]) {
        const half = size / 2
        lay(i, j, half)
        lay(i + half, j, half)
        lay(i, j + half, half)
        lay(i + half, j + half, half)
        return
      }
    }
    // A hole keeps its corners, so its rim has every point it has in the full grid.
    if (!open[k]) block[k] = size
    corner[k] = corner[k + size] = corner[k + size * stride] = corner[k + size * stride + size] = 1
  }
  for (let j = 0; j < depth; j += WIDE) for (let i = 0; i < width; i += WIDE) lay(i, j, WIDE)
  if (tile < Infinity)
    for (let j = 0; j <= depth; j++)
      for (let i = 0; i <= width; i++) if (!(i % tile && j % tile)) corner[j * stride + i] = 1
  const faces = new Uint32Array(6 * width * depth)
  let count = 0
  const face = (a: number, b: number, c: number) => {
    faces[count++] = a
    faces[count++] = b
    faces[count++] = c
  }
  const ring: number[] = []
  function emit(k: number) {
    const size = block[k]
    if (!size) return
    // Round the block the way the full grid winds, stopping wherever a neighbour has a corner.
    ring.length = 0
    if (size > 1) {
      let at = k
      for (const step of [stride, 1, -stride, -1])
        for (let m = 0; m < size; m++, at += step) if (corner[at]) ring.push(at)
    }
    if (ring.length > 4) {
      const middle = k + (size / 2) * (stride + 1)
      for (let m = 0; m < ring.length; m++) face(middle, ring[m], ring[(m + 1) % ring.length])
    } else {
      const b = k + size * stride,
        c = b + size,
        e = k + size
      if (way[k] === 1) {
        face(k, b, c)
        face(c, e, k)
      } else {
        face(k, b, e)
        face(e, b, c)
      }
    }
  }
  const starts: number[] = []
  for (let z = 0; z < depth; z += tile)
    for (let x = 0; x < width; x += tile) {
      starts.push(count)
      for (let j = z; j < min(depth, z + tile); j++)
        for (let i = x; i < min(width, x + tile); i++) emit(j * stride + i)
    }
  starts.push(count)
  return { faces: faces.slice(0, count), starts }
}

type Tile = { x: number; z: number; top: number }

/**
 * The ground of a board: pieced together from tiles for a camera among the hills, and the far view's
 * own triangles once one has stood back far enough to want them. All are the same points on the
 * graphics card. The full grid is only drawn if a camera asks before the tiles are cut, but it stays
 * here as what a pointer hits.
 */
export class Ground extends LOD {
  private readonly near: Mesh
  private readonly field: Field
  private readonly open: ArrayLike<number>
  private readonly bounds: Box3
  private far?: Mesh
  private pieced?: Mesh
  private readonly tiles: Tile[] = []
  private lists: { faces: Uint32Array; starts: number[] }[] = []
  /** Where the camera was when the tiles were last chosen, and its zoom. */
  private readonly seen = new Vector3(Infinity)
  private zoom = 0
  constructor(near: Mesh, field: Field, open: ArrayLike<number>) {
    super()
    this.near = near
    this.field = field
    this.open = open
    this.bounds = new Box3().setFromObject(near)
    this.add(near)
  }
  override update(camera: Camera) {
    const p = camera.projectionMatrix.elements
    // The river's mirror has a slanted near plane. It reflects the ground the main camera chose.
    if ((p[2] || p[6]) && this.zoom) return
    const zoom = p[5] / LENS
    const afar = this.bounds.distanceToPoint(camera.position) > AFAR * zoom
    if (afar && !this.far) this.far = this.lay(distant(this.field, this.normals, this.open))
    if (!afar) this.piece(camera.position, zoom)
    this.near.visible = false
    if (this.pieced) this.pieced.visible = !afar
    if (this.far) this.far.visible = afar
  }
  private get normals() {
    return this.near.geometry.attributes.normal.array
  }
  /** Choose a list for each tile, the nearest tiles first, so that they hide what lies behind. */
  private piece(eye: Vector3, zoom: number) {
    this.pieced ??= this.divide()
    if (this.seen.distanceTo(eye) < PACE && abs(zoom / this.zoom - 1) < 0.05) return
    this.seen.copy(eye)
    this.zoom = zoom
    const { index } = this.pieced.geometry
    if (!index) return
    const away = this.tiles.map(({ x, z, top }) =>
      hypot(
        max(0, x - eye.x, eye.x - x - TILE),
        max(0, z - eye.z, eye.z - z - TILE),
        max(0, eye.y - top),
      ),
    )
    let count = 0
    for (const k of away.map((_, k) => k).sort((a, b) => away[a] - away[b])) {
      const level = STEPS.reduce((best, { from }, i) => (away[k] >= from * zoom ? i : best), 0)
      const { faces, starts } = this.lists[level]
      ;(index.array as Uint32Array).set(faces.subarray(starts[k], starts[k + 1]), count)
      count += starts[k + 1] - starts[k]
    }
    index.clearUpdateRanges()
    index.addUpdateRange(0, count)
    index.needsUpdate = true
    this.pieced.geometry.setDrawRange(0, count)
  }
  private divide() {
    const { heights, stride } = this.field
    const { width, depth } = this.field.layout
    this.lists = STEPS.map(({ limits }) => cut(this.field, this.normals, this.open, limits, TILE))
    for (let z = 0; z < depth; z += TILE)
      for (let x = 0; x < width; x += TILE) {
        let top = -Infinity
        for (let j = z; j <= min(depth, z + TILE); j++)
          for (let i = x; i <= min(width, x + TILE); i++) top = max(top, heights[j * stride + i])
        this.tiles.push({ x: x - width / 2, z: z - depth / 2, top })
      }
    const pieced = this.lay(new Uint32Array(this.lists[0].faces.length))
    pieced.geometry.index?.setUsage(DynamicDrawUsage)
    return pieced
  }
  /** A mesh with triangles of its own over the points of the full grid. */
  private lay(faces: Uint32Array) {
    const { geometry, material, castShadow, receiveShadow, renderOrder, onBeforeRender } = this.near
    const own = new BufferGeometry()
    for (const [name, map] of Object.entries(geometry.attributes)) own.setAttribute(name, map)
    own.setIndex(new BufferAttribute(faces, 1))
    const mesh = new Mesh(own, material)
    this.add(mesh)
    return Object.assign(mesh, { castShadow, receiveShadow, renderOrder, onBeforeRender })
  }
}
