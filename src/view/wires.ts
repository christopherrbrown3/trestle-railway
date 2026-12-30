import type { Alignment, Field } from '../world/field.ts'
import { abs, hypot, max } from '../world/math.ts'
import { roadbed } from './engineering.ts'

// Over an electric line a lens at the height of the mast arms meets one every 21 m. It rides above
// them instead, and comes down again to the side.

type Spot = { x: number; y: number; z: number }

/** Metres from rail top to a lens that clears the masts, 6.5 m high, and sees their arms small. */
const OVER = 9.5
/** How far to the side of the line that holds, and how fast it falls away beyond. */
const ASIDE = 4
const FALL = 1.9
/** Lines this far above or below the train belong to another part of the board. */
const LEVEL = 4
/** Metres along each side of a cell of the index, no less than the height reaches to the side. */
const CELL = 8
const STEP = 2

export class Wires {
  private readonly cells = new Map<string, Spot[]>()

  constructor(field: Field, graph: Alignment) {
    const { layout, profile } = field
    if (!profile.catenary.includes(layout.land)) return
    for (const track of layout.network.tracks) {
      if (track.structure === 'tunnel') continue
      const { length, sample } = roadbed(graph, track)
      const count = Math.ceil(length / STEP)
      for (let i = 0; i <= count; i++) {
        const { x, y, z } = sample((length * i) / count).origin
        const key = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`
        const cell = this.cells.get(key)
        if (cell) cell.push({ x, y, z })
        else this.cells.set(key, [{ x, y, z }])
      }
    }
  }

  /** The lowest a lens may hang here, for a train on a rail at height `rail`. */
  floor(x: number, z: number, rail: number) {
    let floor = -Infinity
    if (!this.cells.size) return floor
    const i = Math.floor(x / CELL),
      j = Math.floor(z / CELL)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const spot of this.cells.get(`${i + a},${j + b}`) ?? []) {
          if (abs(spot.y - rail) > LEVEL) continue
          const aside = hypot(spot.x - x, spot.z - z)
          if (aside < CELL) floor = max(floor, spot.y + OVER - FALL * max(0, aside - ASIDE))
        }
    return floor
  }
}
