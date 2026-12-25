import { Box3, BufferAttribute, BufferGeometry, type Camera, LOD, Mesh } from 'three'
import type { Field } from '../world/field.ts'
import { abs, max, min } from '../world/math.ts'

// Seen from above the whole board, a metre of ground is two pixels wide, and a graphics card works
// out a pixel again for every triangle that touches it. So the far view draws its own triangles
// over the same points: blocks of four or two metres where the land is smooth, and every metre
// along the tracks, the ways, the buildings, the waterline, the cliffs and the rim of the board.

/** How far the board has to be for the far view, in metres through a lens of 40 degrees. */
const AFAR = 380
const LENS = 1 / Math.tan((20 * Math.PI) / 180)
/** The widest block, in metres. */
const WIDE = 4
/** How far the ground may be off, in metres: in the open, and beside whatever stands on it. */
export const SLACK = { open: 0.3, close: 0.06 }
/** How far the turn of a slope and the edge of a painted way may be off, from 0 to 1. */
const TURN = 0.3
const MARK = 0.35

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
    slack[k] = close ? SLACK.close : SLACK.open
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
    along = across = 0
    const fits =
      fit(heights, k, size, 1, 0) &&
      fit(normals, k * 3, size, 3, TURN) &&
      fit(normals, k * 3 + 1, size, 3, TURN) &&
      fit(normals, k * 3 + 2, size, 3, TURN) &&
      fit(paint, k, size, 1, MARK)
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
  const faces = new Uint32Array(6 * width * depth)
  let count = 0
  const face = (a: number, b: number, c: number) => {
    faces[count++] = a
    faces[count++] = b
    faces[count++] = c
  }
  const ring: number[] = []
  for (let k = 0; k < n; k++) {
    const size = block[k]
    if (!size) continue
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
  return faces.slice(0, count)
}

/**
 * The ground of a board: the full grid, and the far view's own triangles once a camera has stood
 * back far enough to want them. Both are the same points on the graphics card.
 */
export class Ground extends LOD {
  private readonly near: Mesh
  private readonly field: Field
  private readonly open: ArrayLike<number>
  private readonly bounds: Box3
  private far?: Mesh
  constructor(near: Mesh, field: Field, open: ArrayLike<number>) {
    super()
    this.near = near
    this.field = field
    this.open = open
    this.bounds = new Box3().setFromObject(near)
    this.add(near)
  }
  override update(camera: Camera) {
    const zoom = camera.projectionMatrix.elements[5] / LENS
    const afar = this.bounds.distanceToPoint(camera.position) > AFAR * zoom
    if (afar && !this.far) {
      this.far = this.thin()
      this.add(this.far)
    }
    this.near.visible = !afar
    if (this.far) this.far.visible = afar
  }
  private thin() {
    const { geometry, material, castShadow, receiveShadow, renderOrder, onBeforeRender } = this.near
    const thin = new BufferGeometry()
    for (const [name, map] of Object.entries(geometry.attributes)) thin.setAttribute(name, map)
    const faces = distant(this.field, geometry.attributes.normal.array, this.open)
    thin.setIndex(new BufferAttribute(faces, 1))
    const mesh = new Mesh(thin, material)
    return Object.assign(mesh, { castShadow, receiveShadow, renderOrder, onBeforeRender })
  }
}
