import type { Bedrock, Block } from './bedrock.ts'

// The sandstone that stands out of a cut is modelled, not painted on the ground, so a camera has
// to look round the very blocks the board lays (see bedrock.ts). Each is taken as its box.

type Spot = { x: number; y: number; z: number }
/** Where the blocks come from. The board's own quarry keeps each cell it has cut. */
export type Ledges = Pick<Bedrock, 'blocks'>

/** Metres along each side of a cell of the quarry, as the board lays them. */
const COURSE = 16
/** Metres along each side of a cell of the index, and between looks along a sight line. */
const CELL = 8
const STEP = 4
/** No block reaches farther than this from the middle of its face. */
const LONGEST = 8
/** A lens this close to a face has little else in its picture. */
const ELBOW = 1.2
/** How far round the engine cells are cut before a sight line asks, in cells. */
const ROUND = 7
/** Cells round a spot, the nearest first. */
const RINGS: [number, number][] = []
for (let b = -ROUND; b <= ROUND; b++)
  for (let a = -ROUND; a <= ROUND; a++) if (Math.hypot(a, b) <= ROUND) RINGS.push([a, b])
RINGS.sort((p, q) => Math.hypot(...p) - Math.hypot(...q))

export class Crags {
  private readonly ledges: Ledges
  private readonly cells = new Map<number, Block[]>()

  /** The cell whose surroundings are all cut. */
  private warmed?: string

  constructor(ledges: Ledges) {
    this.ledges = ledges
  }

  /**
   * Cut the cells round a spot for a few milliseconds. Left to the first line that crosses them,
   * many are cut at once and the picture stutters. The quarry answers at once for a cell it has.
   */
  warm(spot: Spot, budget = 2) {
    const i = Math.floor(spot.x / COURSE),
      j = Math.floor(spot.z / COURSE)
    const here = `${i},${j}`
    if (here === this.warmed) return
    const until = performance.now() + budget
    for (const [a, b] of RINGS) {
      this.ledges.blocks((i + a) * COURSE, (j + b) * COURSE, COURSE)
      if (performance.now() > until) return
    }
    this.warmed = here
  }

  /** The blocks that reach within half a step of a cell, cut when first asked for. */
  private near(i: number, j: number) {
    const key = i * 4096 + j
    let near = this.cells.get(key)
    if (near) return near
    near = []
    const pad = STEP / 2
    const x0 = i * CELL - pad,
      x1 = (i + 1) * CELL + pad,
      z0 = j * CELL - pad,
      z1 = (j + 1) * CELL + pad
    for (let b = Math.floor((z0 - LONGEST) / COURSE); b * COURSE < z1 + LONGEST; b++)
      for (let a = Math.floor((x0 - LONGEST) / COURSE); a * COURSE < x1 + LONGEST; a++)
        for (const block of this.ledges.blocks(a * COURSE, b * COURSE, COURSE)) {
          const reach = Math.hypot(block.width / 2, block.depth) + ELBOW
          const { x, z } = block
          if (x + reach > x0 && x - reach < x1 && z + reach > z0 && z - reach < z1) near.push(block)
        }
    this.cells.set(key, near)
    return near
  }

  /** Whether the lens is in the rock or hard against it. */
  crowds(lens: Spot) {
    return this.near(Math.floor(lens.x / CELL), Math.floor(lens.z / CELL)).some((block) =>
      crosses(block, lens, lens, ELBOW),
    )
  }

  /** Whether a ledge stands between a mark and the lens. */
  hides(mark: Spot, lens: Spot) {
    const dx = lens.x - mark.x,
      dz = lens.z - mark.z
    const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / STEP))
    let last: Block[] | undefined
    for (let step = 0; step <= steps; step++) {
      const near = this.near(
        Math.floor((mark.x + (dx * step) / steps) / CELL),
        Math.floor((mark.z + (dz * step) / steps) / CELL),
      )
      if (near === last) continue
      last = near
      for (const block of near) if (crosses(block, mark, lens, 0)) return true
    }
    return false
  }
}

/** Whether the line from `a` to `b` passes through a block grown by `grow` on every side. */
function crosses(block: Block, a: Spot, b: Spot, grow: number) {
  const { x, y, z, yaw, width, height, depth } = block
  // Most blocks lie wholly above or below the line.
  if (Math.min(a.y, b.y) > y + height + grow || Math.max(a.y, b.y) < y - grow) return false
  const c = Math.cos(yaw),
    s = Math.sin(yaw)
  let enter = 0,
    leave = 1
  /** Narrow the stretch of the line to what lies between two faces. */
  const slab = (from: number, to: number, low: number, high: number) => {
    const run = to - from
    if (Math.abs(run) < 1e-9) return from >= low && from <= high
    const p = (low - from) / run,
      q = (high - from) / run
    enter = Math.max(enter, Math.min(p, q))
    leave = Math.min(leave, Math.max(p, q))
    return enter <= leave
  }
  const ax = a.x - x,
    az = a.z - z,
    bx = b.x - x,
    bz = b.z - z
  return (
    slab(a.y - y, b.y - y, -grow, height + grow) &&
    // Along the face, and back from it into the hill.
    slab(ax * c - az * s, bx * c - bz * s, -width / 2 - grow, width / 2 + grow) &&
    slab(-(ax * s + az * c), -(bx * s + bz * c), -grow, depth + grow)
  )
}
