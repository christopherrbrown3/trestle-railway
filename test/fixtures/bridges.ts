import { InstancedMesh, LOD, Matrix4, Mesh, MeshStandardMaterial, Texture, Vector3 } from 'three'
import type { RailGraph } from '../../src/rail/index.ts'
import type { Parts, Piece } from '../../src/view/bridges/kit.ts'
import { structures } from '../../src/view/engineering.ts'
import type { Maps } from '../../src/view/materials.ts'
import type { Kit } from '../../src/view/scatter.ts'
import type { Field } from '../../src/world/field.ts'
import { kitOf } from './kits.ts'

/** Metres along each side of a cell of the index. */
const CELL = 2
const keyOf = (i: number, j: number, k: number) => ((i + 512) * 1024 + j + 512) * 1024 + k + 512

/** The triangles of the bridges as they are drawn, and what lines of sight run into them. */
export class Steelwork {
  private readonly corners: number[] = []
  private readonly cells = new Map<number, number[]>()
  get count() {
    return this.corners.length / 9
  }
  add(a: Vector3, b: Vector3, c: Vector3) {
    const id = this.count
    this.corners.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z)
    const low = a.clone().min(b).min(c).divideScalar(CELL).floor()
    const high = a.clone().max(b).max(c).divideScalar(CELL).floor()
    for (let i = low.x; i <= high.x; i++)
      for (let j = low.y; j <= high.y; j++)
        for (let k = low.z; k <= high.z; k++) {
          const key = keyOf(i, j, k)
          const cell = this.cells.get(key)
          if (cell) cell.push(id)
          else this.cells.set(key, [id])
        }
  }
  /** Metres from `from` to the first bridge on the way to `to`, or Infinity. */
  hit(from: Vector3, to: Vector3) {
    const long = from.distanceTo(to)
    const way = to.clone().sub(from).divideScalar(long)
    const p = this.corners
    let least = Infinity
    // Walk the cells the line runs through.
    const at = from.clone().divideScalar(CELL).floor().toArray()
    const o = from.toArray(),
      d = way.toArray()
    const step = d.map(Math.sign)
    const next = d.map((s, i) =>
      s ? ((at[i] + (s > 0 ? 1 : 0)) * CELL - o[i]) / s : Number.POSITIVE_INFINITY,
    )
    const stride = d.map((s) => (s ? CELL / Math.abs(s) : Number.POSITIVE_INFINITY))
    for (let gone = 0; gone <= long; ) {
      for (const id of this.cells.get(keyOf(at[0], at[1], at[2])) ?? []) {
        const n = id * 9
        const e1 = [p[n + 3] - p[n], p[n + 4] - p[n + 1], p[n + 5] - p[n + 2]],
          e2 = [p[n + 6] - p[n], p[n + 7] - p[n + 1], p[n + 8] - p[n + 2]]
        const hx = d[1] * e2[2] - d[2] * e2[1],
          hy = d[2] * e2[0] - d[0] * e2[2],
          hz = d[0] * e2[1] - d[1] * e2[0]
        const det = e1[0] * hx + e1[1] * hy + e1[2] * hz
        if (Math.abs(det) < 1e-9) continue
        const sx = o[0] - p[n],
          sy = o[1] - p[n + 1],
          sz = o[2] - p[n + 2]
        const u = (sx * hx + sy * hy + sz * hz) / det
        if (u < 0 || u > 1) continue
        const qx = sy * e1[2] - sz * e1[1],
          qy = sz * e1[0] - sx * e1[2],
          qz = sx * e1[1] - sy * e1[0]
        const w = (d[0] * qx + d[1] * qy + d[2] * qz) / det
        if (w < 0 || u + w > 1) continue
        const t = (e2[0] * qx + e2[1] * qy + e2[2] * qz) / det
        if (t > 0 && t <= long) least = Math.min(least, t)
      }
      const axis = next.indexOf(Math.min(...next))
      if (least <= next[axis]) return least
      gone = next[axis]
      at[axis] += step[axis]
      next[axis] += stride[axis]
    }
    return least
  }
}

const maps = Object.fromEntries(
  ['rock', 'masonry', 'masonry-n', 'oak', 'ballast', 'ballast-n'].map((n) => [n, new Texture()]),
) as Maps

/** Build the bridges of an Appalachian layout, with the timbers and masonry Blender modelled. */
export async function steelwork(field: Field, graph: RailGraph) {
  const root = structures(field, graph, maps, new MeshStandardMaterial())
  const { mouths, parts } = root.userData as { mouths?: { masonry: Mesh }; parts: Parts }
  mouths?.masonry.removeFromParent()
  parts.concrete?.removeFromParent()
  root.updateMatrixWorld(true)
  const all = new Steelwork()
  const lay = (position: ArrayLike<number>, index: ArrayLike<number>, turn: Matrix4) => {
    const corner = (i: number) =>
      new Vector3().fromArray(position as number[], index[i] * 3).applyMatrix4(turn)
    for (let i = 0; i < index.length; i += 3) all.add(corner(i), corner(i + 1), corner(i + 2))
  }
  root.traverse((o) => {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh || o.parent instanceof LOD) return
    // Only what holds up the track. The bores and their banks are the hill's.
    if (!/trestles/.test(o.name)) return
    const position = o.geometry.getAttribute('position').array
    const index = o.geometry.index?.array ?? Array.from({ length: position.length / 3 }, (_, i) => i)
    lay(position, index, o.matrixWorld)
  })
  const place = (kit: Kit, pieces: readonly Piece[]) => {
    for (const { model, at, turn, scale } of pieces) {
      const found = kit.models.find((m) => m.name === model)
      if (!found) throw new Error(`no ${model}`)
      const { start, count } = found.levels[0]
      lay(
        kit.position,
        kit.index.subarray(start, start + count),
        new Matrix4().compose(at, turn, scale),
      )
    }
  }
  place(
    await kitOf('trestle'),
    parts.trestle.filter((p) => p.model !== 'Bolt' && p.model !== 'Bumper'),
  )
  place(await kitOf('abutment'), parts.abutment)
  return all
}

/** Build the stone viaducts of a layout in the Alps, without the tunnels cut from the same stone. */
export function stonework(field: Field, graph: RailGraph) {
  const line = field.layout.network.tracks
    .filter((track) => track.structure === 'bridge')
    .flatMap((track) => {
      const count = Math.ceil(graph.length(track.id))
      return Array.from(
        { length: count + 1 },
        (_, i) =>
          graph.sample({ track: track.id, s: (graph.length(track.id) * i) / count, dir: 1 }).position,
      )
    })
  const root = structures(field, graph, maps)
  root.updateMatrixWorld(true)
  const all = new Steelwork()
  root.traverse((o) => {
    if (!(o instanceof Mesh) || o instanceof InstancedMesh) return
    const position = o.geometry.getAttribute('position')
    const index = o.geometry.index
    const corner = (i: number) =>
      new Vector3()
        .fromBufferAttribute(position, index ? index.getX(i) : i)
        .applyMatrix4(o.matrixWorld)
    for (let i = 0; i < (index?.count ?? position.count); i += 3) {
      const [a, b, c] = [corner(i), corner(i + 1), corner(i + 2)]
      if (line.some(({ x, z }) => Math.hypot(a.x - x, a.z - z) < 5)) all.add(a, b, c)
    }
  })
  return all
}
