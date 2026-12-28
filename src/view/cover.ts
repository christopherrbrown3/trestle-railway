import { hypot, max, min } from '../world/math.ts'
import { type Plant, SHRUBS } from './planting.ts'
import type { Rock } from './stones.ts'

// The crowns, trunks and ledges a camera has to look round. Terrain and buildings are a height
// field (see sight.ts). A crown is not: a lens can see under it, over it or past it.

type Spot = { x: number; y: number; z: number }
/** An egg of leaves or a lump of stone, and the trunk under it. */
type Mass = { x: number; y: number; z: number; radius: number; tall: number; foot?: number }

/** Metres along each side of a cell of the index. */
const CELL = 12
/** How far from the lens a crown still fills much of the picture. */
export const ELBOW = 2.5
/** The height of a ledge over its foot at scale 1 (see stones.ts). */
const CREST = 2.3

export class Cover {
  private readonly masses: Mass[] = []
  private readonly cells = new Map<number, number[]>()

  constructor(plants: readonly Plant[], stones: readonly Rock[]) {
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
}
