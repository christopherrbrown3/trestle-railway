import { hypot, max, min } from '../world/math.ts'
import { type Plant, SHRUBS } from './planting.ts'
import type { Rock } from './stones.ts'

// The crowns, trunks and ledges a camera has to look round. Terrain and buildings are a height
// field (see sight.ts). A crown is not: a lens can see under it, over it or past it.

type Spot = { x: number; y: number; z: number }
/** An egg of leaves or a lump of stone, and the trunk under it. */
type Mass = { x: number; y: number; z: number; radius: number; tall: number; foot?: number }
/** A tree piece as forest.ts draws it: `y` is its foot, and `h` and `w` scale its height and spread. */
export type Fir = { x: number; y: number; z: number; h: number; w: number }

/** Metres along each side of a cell of the index. */
const CELL = 12
/** How far from the lens a crown still fills much of the picture. */
export const ELBOW = 2.5
/** The height of a ledge over its foot at scale 1 (see stones.ts). */
const CREST = 2.3
/** The lowest boughs and the tip of a fir over its foot at scale 1, and how far its boughs reach. */
const BOUGHS = 1.77
const TIP = 10.7
const REACH = 2.6
/** How near its boughs a lens may come, in metres. */
const NEEDLES = 1.6

/** How far the boughs of a fir reach at a height over its foot. */
export function spread({ h, w }: Fir, up: number) {
  const t = (up / h - BOUGHS) / (TIP - BOUGHS)
  return t > 1 ? 0 : REACH * w * (1 - max(0, t)) ** 0.72
}

export class Cover {
  private readonly masses: Mass[] = []
  private readonly cells = new Map<number, number[]>()
  private readonly firs = new Map<number, Fir[]>()

  constructor(plants: readonly Plant[], stones: readonly Rock[], firs: readonly Fir[] = []) {
    for (const fir of firs) {
      const reach = REACH * fir.w + NEEDLES
      for (let i = Math.floor((fir.x - reach) / CELL); i <= (fir.x + reach) / CELL; i++)
        for (let j = Math.floor((fir.z - reach) / CELL); j <= (fir.z + reach) / CELL; j++) {
          const key = i * 4096 + j
          const cell = this.firs.get(key)
          if (cell) cell.push(fir)
          else this.firs.set(key, [fir])
        }
    }
    for (const { x, y, z, radius, height, species } of plants) {
      const shrub = SHRUBS.has(species)
      this.add({
        x,
        y: y + height * (shrub ? 0.4 : 0.6),
        z,
        radius,
        tall: height * (shrub ? 0.6 : 0.42),
        foot: shrub ? undefined : y,
      })
    }
    for (const { model, x, y, z, scale } of stones) {
      if (!model.startsWith('outcrop')) continue
      const tall = (CREST * scale[1]) / 2
      this.add({ x, y: y + tall, z, radius: 2.3 * max(scale[0], scale[2]), tall })
    }
  }

  private add(mass: Mass) {
    const id = this.masses.push(mass) - 1
    const reach = mass.radius + ELBOW
    for (let i = Math.floor((mass.x - reach) / CELL); i <= (mass.x + reach) / CELL; i++)
      for (let j = Math.floor((mass.z - reach) / CELL); j <= (mass.z + reach) / CELL; j++) {
        const key = i * 4096 + j
        const cell = this.cells.get(key)
        if (cell) cell.push(id)
        else this.cells.set(key, [id])
      }
  }

  private near(x: number, z: number) {
    return this.cells.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL))
  }

  /** Whether the lens is in a crown or close enough that its leaves would fill the picture. */
  crowds(lens: Spot) {
    const firs = this.firs.get(Math.floor(lens.x / CELL) * 4096 + Math.floor(lens.z / CELL))
    const among = firs?.some((fir) => {
      const up = lens.y - fir.y
      if (up > TIP * fir.h + NEEDLES) return false
      return hypot(fir.x - lens.x, fir.z - lens.z) < spread(fir, up) + NEEDLES
    })
    if (among) return true
    return !!this.near(lens.x, lens.z)?.some((id) => {
      const m = this.masses[id]
      if (m.foot !== undefined && lens.y > m.foot && lens.y < m.y)
        if (hypot(m.x - lens.x, m.z - lens.z) < 1.2) return true
      const u = (m.x - lens.x) / (m.radius + ELBOW),
        v = (m.y - lens.y) / (m.tall + ELBOW),
        w = (m.z - lens.z) / (m.radius + ELBOW)
      return u * u + v * v + w * w < 1
    })
  }

  /** Whether leaves, a trunk or a ledge stand between a mark and the lens. */
  hides(mark: Spot, lens: Spot) {
    const dx = lens.x - mark.x,
      dy = lens.y - mark.y,
      dz = lens.z - mark.z
    const flat = dx * dx + dz * dz || 1e-6
    const steps = Math.ceil(Math.sqrt(flat) / 4)
    if (this.veils(mark, lens)) return true
    let last: number[] | undefined
    for (let step = 0; step <= steps; step++) {
      const cell = this.near(mark.x + (dx * step) / steps, mark.z + (dz * step) / steps)
      if (!cell || cell === last) continue
      last = cell
      for (const id of cell) {
        const m = this.masses[id]
        const x = m.x - mark.x,
          z = m.z - mark.z
        const at = min(1, max(0, (x * dx + z * dz) / flat))
        const off = hypot(x - at * dx, z - at * dz)
        if (off > m.radius) continue
        const y = mark.y + at * dy
        if (off < 0.35 && m.foot !== undefined && y > m.foot && y < m.y) return true
        const a = -x / m.radius,
          b = (mark.y - m.y) / m.tall,
          c = -z / m.radius
        const u = dx / m.radius,
          v = dy / m.tall,
          w = dz / m.radius
        const t = min(1, max(0, -(a * u + b * v + c * w) / (u * u + v * v + w * w)))
        if (hypot(a + u * t, b + v * t, c + w * t) < 1) return true
      }
    }
    return false
  }

  /** Whether firs stand here, close in on the line. */
  get wooded() {
    return this.firs.size > 0
  }

  /** Whether the boughs of a fir stand between a mark and the lens. */
  veils(mark: Spot, lens: Spot) {
    if (!this.wooded) return false
    const dx = lens.x - mark.x,
      dy = lens.y - mark.y,
      dz = lens.z - mark.z
    const flat = dx * dx + dz * dz || 1e-6
    const steps = Math.ceil(Math.sqrt(flat) / 4)
    let last: Fir[] | undefined
    for (let step = 0; step <= steps; step++) {
      const i = Math.floor((mark.x + (dx * step) / steps) / CELL),
        j = Math.floor((mark.z + (dz * step) / steps) / CELL)
      const cell = this.firs.get(i * 4096 + j)
      if (!cell || cell === last) continue
      last = cell
      for (const fir of cell) {
        const x = fir.x - mark.x,
          z = fir.z - mark.z
        const at = (x * dx + z * dz) / flat
        const off = hypot(x - at * dx, z - at * dz)
        const reach = REACH * fir.w
        if (off >= reach) continue
        // Over the stretch above its widest boughs, the line is nearest to a cone in the middle or
        // where it is lowest.
        const half = Math.sqrt((reach * reach - off * off) / flat)
        for (const k of [0, -0.7, -0.35, 0.35, 0.7]) {
          const t = at + k * half
          if (t < 0 || t > 1) continue
          const near = hypot(x - t * dx, z - t * dz)
          if (near < spread(fir, mark.y + t * dy - fir.y)) return true
        }
      }
    }
    return false
  }
}
