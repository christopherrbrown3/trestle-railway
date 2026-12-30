import { type Material, Quaternion, Vector3 } from 'three'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, min, mix, noise, PI, sin, smooth } from '../world/math.ts'
import { type Bed, strata } from './landscape.ts'
import { boulderOf, type Riverbed } from './riverbed.ts'
import { type Heap, type Kit, Scatter } from './scatter.ts'
import type { Ways } from './ways.ts'

// Where the sandstone crops out on Appalachian land. The ground shader paints its beds by band
// height (see `hollowGround`). The same height, worked out here, says where each bed comes to
// the surface on a cut or a gorge wall, so the ledges modelled for it (tools/scenery/rock.py) lie
// exactly on the painted bed and end at its joints. A few beds at a time stand in one upright
// riser with a bench on top, as a drilled cut does, and what broke off lies at the foot.

const { floor } = Math
const fract = (x: number) => x - floor(x)
/** Three numbers from 0 to 1 that depend on nothing but `a` and `b`. */
function roll(a: number, b: number): [number, number, number] {
  const n = sin(a * 127.1 + b * 311.7) * 43758.5453
  return [fract(n), fract(n * 7.13), fract(n * 53.71)]
}

/** The slow undulation the ground shader adds to its beds. Both must stay the same. */
function swell(x: number, y: number, z: number, k: number) {
  return (
    0.5 +
    0.25 *
      (sin(x * k + z * k * 0.55 + y * k * 0.3 + 1.7 * sin(z * k * 0.74 + y * k * 0.4)) +
        sin(z * k * 0.93 - x * k * 0.36 + 1.3 * sin(x * k * 0.61 - y * k * 0.5)))
  )
}
const wave = (x: number, y: number, z: number) => swell(x + 7.3, y + 7.3, z + 7.3, 0.37) - 0.5

/** A wash runs down several beds at a time. The same hollow collects the fallen shale below. */
function wash(x: number, z: number) {
  const channel = noise(x * 0.083, z * 0.083) + 0.34 * noise(x * 0.23, z * 0.23)
  return smooth(0.26, 0, abs(channel))
}

/** Band height: the beds lie level in it, while in the world they dip and undulate a little. */
export function band(x: number, y: number, z: number) {
  return y + 0.04 * x + (swell(x, y, z, 0.031) - 0.5) * 0.9 + wave(x, y, z) * 0.14
}

/** A block as its course would have it, before it is known what holds it up. */
type Found = Block & {
  /** The middle of its course on the slope, the way it faces and how far it stands out. */
  at: { x: number; z: number; nx: number; nz: number; push: number; slope: number; low: number }
}

/** Whether a point lies over a block. */
function covers(b: Found, x: number, z: number) {
  const dx = x - b.x,
    dz = z - b.z
  const along = dx * cos(b.yaw) - dz * sin(b.yaw),
    back = -(dx * sin(b.yaw) + dz * cos(b.yaw))
  return abs(along) <= b.width / 2 && back >= -0.05 && back <= b.depth
}

/** One block of a bed: `x`, `y`, `z` is the middle of the foot of its front face. */
export type Block = {
  x: number
  y: number
  z: number
  /** The way its face looks, a bearing for `rotation.y`. */
  yaw: number
  width: number
  height: number
  /** From the front of the block back into the hill. */
  depth: number
  /** How much of its top lies open before the next bed begins. */
  bench: number
  /** Nought within a sound run of rock, one where the run has broken off. */
  worn: number
  dice: number
}
/** Where a plant roots on a block: under the lowest of its worn top. */
export const soilOf = (b: Block) => b.y + 0.94 * b.height - 0.04

/** Something that came down: a block or a patch of rubble at the foot of a face. */
export type Fallen = {
  x: number
  y: number
  z: number
  yaw: number
  size: number
  dice: number
  fall?: { x: number; z: number }
}

/** A face at least this steep, rise over run, is bare rock. */
export const STEEP = 1.05
/** How far a riser may stand out from the slope behind it. */
const PROUD = 2.1
/** The share of `Field.site` that a building's own plot has, with less than a metre round its walls. */
const PLOT = 0.9
/** What a ledge leaves free beside the masonry and timber of a bridge, in metres. */
const ABUTMENT = 0.35
/** Places along a block where that is measured, and the least of a block worth laying there. */
const PLACES = 8
const STUB = 0.9
/** Maximum joint spacing and how far a cell must look past its edge for support. */
const SPAN = 5.8
/** The most air a block may show under its front, and how far in from the face that is judged. */
const DAYLIGHT = 0.3
const INSET = 0.25
/** How far a block that stands on soil alone comes out of the bank. */
const LIP = 0.35

type Course = {
  bed: number
  n: number
  face: number
  length: number
  /** How much of its length lies on a face steep enough to be bare. */
  bare: number
  x: number
  y: number
  z: number
  nx: number
  nz: number
  slope: number
}

export class Bedrock {
  private readonly field: Field
  private readonly beds: Bed[]
  private readonly ways: Ways
  /** How far each bed lies above the foot of its riser, and where its joints run. */
  private readonly lie: { rise: number; spacing: number; phase: number; foot: number }[] = []
  constructor(field: Field, ways: Ways) {
    this.field = field
    this.ways = ways
    this.beds = strata(field.layout.seed)
    let foot = -Infinity,
      tall = 0,
      riser = 0
    for (const [k, bed] of this.beds.entries()) {
      // A riser is two to four beds high.
      if (bed.bottom - foot > tall) {
        foot = bed.bottom
        tall = 1.3 + 1.9 * roll(k, 3)[0]
        riser = k
      }
      // Hard beds hold together in broad, bare faces. Thin beds break up along closer joints.
      // Some joints cut straight through a whole riser.
      const [own, spread, start] = roll(k, 5)
      const [, wide, from] = roll(riser, 7)
      const alone = k > riser + 2 && own > 0.56
      const hard = smooth(0.4, 1.6, bed.top - bed.bottom)
      this.lie.push({
        rise: bed.bottom - foot,
        foot: riser,
        spacing: alone ? 1.4 + 2.1 * spread + 2.3 * hard : 2 + 3.8 * wide,
        phase: (alone ? start : from) * 5,
      })
    }
  }

  /** The height of the ground, for telling whether a cell of rock is in the picture. */
  height(x: number, z: number) {
    return this.field.at(x, z)
  }

  private find(level: number) {
    let lo = 0,
      hi = this.beds.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (this.beds[mid].bottom < level) lo = mid + 1
      else hi = mid
    }
    return lo
  }

  /**
   * How steep a face is along a few metres of its contour. The grid crosses most faces slantwise,
   * so single cells at the foot or the brow are steep and flat by turns.
   */
  private steepness(i: number, j: number, gx: number, gz: number) {
    const { heights: h, stride, layout } = this.field
    const slope = hypot(gx, gz)
    let sum = slope,
      n = 1
    for (const step of [-2, -1, 1, 2]) {
      const a = i - Math.round((gz / slope) * step),
        b = j + Math.round((gx / slope) * step)
      if (a < 0 || b < 0 || a >= layout.width || b >= layout.depth) continue
      const k = b * stride + a
      const across = h[k + 1] + h[k + stride + 1] - h[k] - h[k + stride],
        down = h[k + stride] + h[k + stride + 1] - h[k] - h[k + 1]
      sum += hypot(across, down) / 2
      n++
    }
    return sum / n
  }

  /** The runs of bed that come to the surface inside a rectangle, split at their joints. */
  private courses(x0: number, z0: number, x1: number, z1: number) {
    const { beds, field } = this
    const { heights: h, site, lane, portal, stride, layout } = field
    const { width: w, depth: d } = layout
    const found = new Map<string, Course>()
    const corner = [0, 1, stride + 1, stride]
    const at = [0, 0, 0, 0]
    const px = [0, 1, 1, 0],
      pz = [0, 0, 1, 1]
    for (let j = max(0, floor(z0 + d / 2)); j < min(d, z1 + d / 2); j++) {
      for (let i = max(0, floor(x0 + w / 2)); i < min(w, x1 + w / 2); i++) {
        const idx = j * stride + i
        const a = h[idx],
          b = h[idx + 1],
          c = h[idx + stride + 1],
          e = h[idx + stride]
        const gx = (b + c - a - e) / 2,
          gz = (e + c - a - b) / 2
        if (hypot(gx, gz) < STEEP / 2 || portal[idx] || portal[idx + stride + 1]) continue
        // Rock may stand close behind a building, but not on its plot nor in a street.
        if (site[idx] > PLOT || lane[idx] > 0.02) continue
        const slope = this.steepness(i, j, gx, gz)
        const x = i - w / 2,
          z = j - d / 2
        at[0] = band(x, a, z)
        at[1] = band(x + 1, b, z)
        at[2] = band(x + 1, c, z + 1)
        at[3] = band(x, e, z + 1)
        const top = max(at[0], at[1], at[2], at[3])
        // Downhill is the way the face looks.
        const fall = hypot(gx, gz)
        const nx = -gx / fall,
          nz = -gz / fall
        const alongZ = abs(nx) > abs(nz)
        const face = (alongZ ? 2 : 0) + ((alongZ ? nx : nz) > 0 ? 1 : 0)
        for (
          let k = this.find(min(at[0], at[1], at[2], at[3]));
          k < beds.length && beds[k].bottom < top;
          k++
        ) {
          const level = beds[k].bottom
          const ends: number[][] = []
          for (let q = 0; q < 4 && ends.length < 2; q++) {
            const r = (q + 1) % 4
            if (at[q] < level === at[r] < level) continue
            const t = (level - at[q]) / (at[r] - at[q])
            ends.push([
              x + mix(px[q], px[r], t),
              mix(h[idx + corner[q]], h[idx + corner[r]], t),
              z + mix(pz[q], pz[r], t),
            ])
          }
          if (ends.length < 2) continue
          const [p, r] = ends
          const length = hypot(p[0] - r[0], p[2] - r[2])
          const mx = (p[0] + r[0]) / 2,
            my = (p[1] + r[1]) / 2,
            mz = (p[2] + r[2]) / 2
          const { spacing, phase } = this.lie[k]
          const n = floor(((alongZ ? mz : mx) + wave(mx, my, mz) * 0.5) / spacing + phase)
          const key = `${k},${n},${face},${Math.round((alongZ ? mx : mz) / 4)}`
          let course = found.get(key)
          if (!course) {
            course = { bed: k, n, face, length: 0, bare: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0, slope: 0 }
            found.set(key, course)
          }
          course.length += length
          if (slope >= STEEP) course.bare += length
          course.x += mx * length
          course.y += my * length
          course.z += mz * length
          course.nx += nx * length
          course.nz += nz * length
          course.slope += slope * length
        }
      }
    }
    return found.values()
  }

  private readonly known = new Map<string, Block[]>()
  /** The blocks whose bed crops out within the square cell at `x0`, `z0`. */
  blocks(x0: number, z0: number, size: number): Block[] {
    const key = `${x0},${z0},${size}`
    let blocks = this.known.get(key)
    if (!blocks) {
      blocks = this.quarry(x0, z0, size)
      this.known.set(key, blocks)
    }
    return blocks
  }

  /** How far a bed stands out from the slope at the foot of its face. */
  private stand(k: number, x: number, z: number, slope: number) {
    const push = 0.05 + 0.34 * roll(k, 9)[1] + 0.2 * noise(x * 0.09, z * 0.09 + k * 1.7)
    return push + min(PROUD, this.lie[k].rise / slope)
  }

  /** The blocks of the courses in a rectangle that neither the line nor anything built rules out. */
  private found(x0: number, z0: number, x1: number, z1: number) {
    const { field, beds } = this
    const blocks: Found[] = []
    // Never into the way of a train, whatever runs there.
    // Keep a full ledge's depth between the swept path of a train and a rock lip.
    // With a lower line around the bend even a short shelf can screen its wheels.
    const clear = field.profile.clear + PROUD
    const taken = (x: number, z: number) =>
      field.at(x, z, field.site) > PLOT || field.at(x, z, field.lane) > 0.1
    for (const course of this.courses(x0, z0, x1, z1)) {
      const { length, bed: k, n } = course
      let x = course.x / length,
        z = course.z / length
      const y = course.y / length,
        slope = course.slope / length
      const bed = beds[k]
      const { spacing, foot } = this.lie[k]
      // A block is there whole or not at all, or the last row of a face would look like teeth.
      if (length < spacing * 0.4 || course.bare < length / 2) continue
      const long = hypot(course.nx, course.nz) || 1
      const nx = course.nx / long,
        nz = course.nz / long
      const [dice, other, third] = roll(n + course.face * 17.3, k * 5.1)
      // At the base of a riser many joints run through two beds, and here and there through
      // three. They stay one unbroken face. The shader still follows the buried partings.
      const whole = roll(n, foot + 0.73)[0]
      let last = foot + (whole < 0.4 ? 2 : whole < 0.8 ? 1 : 0)
      while (this.lie[last]?.foot !== foot) last--
      if (k > foot && k <= last) continue
      last = max(last, k)
      // Under a brow only the beds that the hill still covers belong to the face.
      const over = (top: number) => {
        const back = (top - bed.bottom) / slope + 0.5
        return y + top - bed.bottom > field.at(x - nx * back, z - nz * back)
      }
      while (last > k && over(beds[last].top)) last--
      const height = beds[last].top - bed.bottom
      // Whole runs of weak stone have slumped away, exposing the continuous rock behind them.
      // At the sides of a gully the surviving beds recede gradually into the bank.
      const wear = wash(x, z)
      const soft = 1 - smooth(0.4, 1.6, height)
      if (dice < 0.04 + wear * (0.54 + 0.55 * soft)) continue
      // Slumped caps retreat in tongues, cutting diagonally across the run of the beds.
      const slump = smooth(-0.36, 0.42, noise(x * 0.11 + y * 0.08, z * 0.11 - y * 0.06))
      const relief = (1 - wear) * (1 - 0.54 * soft) * (1 - 0.82 * slump)
      // Neighbours stand nearly flush, so that a course reads as one run of rock.
      const uneven = 0.16 * (other - 0.5) + 0.3 * noise(x * 0.13 + k * 3.1, z * 0.13)
      let push = clamp(this.stand(k, x, z, slope) * relief + uneven, 0.02, PROUD)
      // The wall is walked slantwise where it runs across the joints. Some joints have opened,
      // most are shut tight and the ledge runs on into the next.
      const shut = third < 0.72 ? 1.24 : 1
      let width = min(SPAN, (min(length, spacing / max(abs(nx), abs(nz))) + 0.02) * shut)
      for (const along of [-0.5, 0, 0.5]) {
        const px = x + nz * along * width,
          pz = z - nx * along * width
        push = min(push, this.ways.gap(px, y, pz, y + height) - clear)
        // Nor over the edge of a building's plot or a street.
        while (push > 0 && taken(px + nx * push, pz + nz * push)) push -= 0.2
      }
      if (push < 0) continue
      const depth = push + height / slope + 0.5
      if (depth > SPAN) continue
      // An abutment or a trestle stands in a notch of its own, and the ledges are cut to fit it.
      const room = this.room(x, y, z, nx, nz, width, push, depth)
      if (room) {
        const [from, to] = room
        if ((to - from) * width < STUB) continue
        const shift = ((from + to) / 2) * width
        x += nz * shift
        z -= nx * shift
        width *= to - from
      }
      // Where a cut rolls over into a shelf, bury the last lip in the soil. Even a narrow
      // upstand on the brow can cut across the wheels of the train on the lower shelf.
      const bx = x - nx * (depth - push),
        bz = z - nz * (depth - push)
      const offset = 0.32 * width
      const behind = min(
        field.at(bx, bz),
        field.at(bx + nz * offset, bz - nx * offset),
        field.at(bx - nz * offset, bz + nx * offset),
      )
      const low = max(0, y + height - behind + 0.28)
      if (low > height * 0.75) continue
      // Nor into a tunnel from behind.
      let free = true
      for (let back = -push; free && back < depth - push + 0.1; back += 0.8)
        free =
          this.ways.gap(x - nx * back, y - low, z - nz * back, y - low + height, true) >
          field.profile.clear + 1.15 + width * 0.42
      if (!free) continue
      const next = beds[last + 1]
      const bench = next
        ? push + (next.bottom - bed.bottom) / slope - this.stand(last + 1, x, z, slope)
        : 0
      blocks.push({
        at: { x, z, nx, nz, push, slope, low },
        bench: low > 0.1 ? 0 : bench,
        worn: max(wear, slump * slump),
        x: x + nx * push,
        y: y - 0.02 - low,
        z: z + nz * push,
        yaw: Math.atan2(nx, nz) + (other - 0.5) * 0.06,
        width,
        height: height + min(0.04, 0.03 * height) * other,
        depth,
        dice,
      })
    }
    return blocks
  }

  /**
   * The longest stretch of a block that keeps clear of the masonry and timber of a bridge, as
   * shares of its width from its middle, or nothing where all of it does.
   */
  private room(
    x: number,
    y: number,
    z: number,
    nx: number,
    nz: number,
    width: number,
    push: number,
    depth: number,
  ) {
    let start = 0,
      from = 0,
      to = 0
    for (let i = 0; i <= PLACES; i++) {
      const along = (i / PLACES - 0.5) * width
      const clear = [-push, depth / 2 - push, depth - push].every(
        (back) =>
          this.ways.built(x - nx * back + nz * along, y, z - nz * back - nx * along) > ABUTMENT,
      )
      if (!clear) start = i + 1
      else if (i - start > to - from) {
        from = start
        to = i
      }
    }
    if (to - from === PLACES) return
    return [from / PLACES - 0.5, to / PLACES - 0.5] as const
  }

  /**
   * Whether a block rests on something: at each of three places under its front, the ground or
   * the top of a lower block comes up to its foot.
   */
  private rests(b: Found, below: readonly Found[]) {
    const c = cos(b.yaw),
      s = sin(b.yaw)
    return [-0.35, 0, 0.35].every((along) => {
      const x = b.x + c * along * b.width - s * INSET,
        z = b.z - s * along * b.width - c * INSET
      const floor = b.y - DAYLIGHT
      return (
        this.field.at(x, z) >= floor ||
        below.some(
          (o) => o.y < b.y - 0.1 && o.y + o.height >= floor && abs(o.x - x) < SPAN && covers(o, x, z),
        )
      )
    })
  }

  /** Whether lower blocks run under most of a block's front. */
  private borne(b: Found, below: readonly Found[]) {
    const c = cos(b.yaw),
      s = sin(b.yaw)
    const held = [-0.35, 0, 0.35].filter((along) => {
      const x = b.x + c * along * b.width - s * INSET,
        z = b.z - s * along * b.width - c * INSET
      return below.some(
        (o) =>
          o.y < b.y - 0.1 &&
          o.y + o.height >= b.y - DAYLIGHT &&
          abs(o.x - x) < SPAN &&
          covers(o, x, z),
      )
    })
    return held.length > 1
  }

  private quarry(x0: number, z0: number, size: number): Block[] {
    // Far enough past the cell to find what holds up the blocks at its edge.
    const margin = SPAN + 0.5
    const found = this.found(x0 - margin, z0 - margin, x0 + size + margin, z0 + size + margin)
    // From the foot of each face upward, so that what a block stands on is already settled.
    found.sort((a, b) => a.y - b.y || a.x - b.x || a.z - b.z)
    const laid: Found[] = []
    const blocks: Block[] = []
    for (const b of found) {
      const { x, z, nx, nz, slope, low } = b.at
      // One that juts out over nothing goes back into the bank until it rests, or not at all.
      let { push } = b.at
      // With no ledge below to carry it, a block comes out of the bank only by a lip.
      if (push > LIP && !this.borne(b, laid)) {
        push = LIP
        b.x = x + nx * push
        b.z = z + nz * push
      }
      while (!this.rests(b, laid) && push > -0.3) {
        push -= 0.2
        b.x = x + nx * push
        b.z = z + nz * push
      }
      if (!this.rests(b, laid)) continue
      const sunk = b.at.push - push
      b.depth -= sunk
      b.bench = max(0, b.bench - sunk)
      // It still has to reach back past the face.
      if (b.depth < b.height / slope + 0.2 - min(0, low)) continue
      laid.push(b)
      if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue
      const { at: _, ...block } = b
      blocks.push(block)
    }
    return blocks
  }

  /** What lies at the foot of the faces in a cell. */
  fallen(x0: number, z0: number, size: number): Fallen[] {
    const { field } = this
    const found: Fallen[] = []
    const step = 0.8
    for (let j = 0; j < size / step; j++)
      for (let i = 0; i < size / step; i++) {
        const [a, b, c] = roll(x0 / step + i + 0.31, z0 / step + j + 0.77)
        const x = x0 + (i + a) * step,
          z = z0 + (j + b) * step
        const slope = field.slope(x, z)
        if (slope > STEEP * 0.95) continue
        const gx = (field.at(x + 0.5, z) - field.at(x - 0.5, z)) / max(slope, 0.05),
          gz = (field.at(x, z + 0.5) - field.at(x, z - 0.5)) / max(slope, 0.05)
        // Look up the hill for the face it came from.
        let gap = 0
        for (let r = 0.8; r < 4.5; r += 0.9)
          if (field.slope(x + gx * r, z + gz * r) >= STEEP) {
            gap = r
            break
          }
        if (!gap) continue
        // A fan of scree at the mouth of the wash, with only occasional blocks between fans.
        const chance = (1 - gap / 5.5) * (0.1 + 0.68 * wash(x, z) + 0.18 * noise(x * 0.11, z * 0.11))
        if (c > chance) continue
        const dice = fract(c * 91.7)
        const large = dice > 0.66
        const y = field.at(x, z)
        const rail = this.ways.gap(x, y, z, y + (large ? 1 : 0.3))
        const stone = 0.6 + 0.75 * b * b
        if (rail < (large ? field.profile.clear + 0.95 : field.profile.ballastToe + 0.75)) continue
        if (field.at(x, z, field.site) > 0.05 || field.at(x, z, field.lane) > 0.05) continue
        // On a slope it beds down until its downhill edge is in the soil.
        const bed = large ? min(0.5, slope * 0.45) * stone : 0
        // A patch of smaller stones follows the slope all the way to its downhill edge.
        const fall = large ? undefined : { x: gx * slope, z: gz * slope }
        found.push({ x, y: y - bed, z, yaw: a * 2 * PI, size: stone, dice, fall })
      }
    return found
  }
}

/** The ledges with a broken end, as tools/scenery/rock.py names them. */
const SPURS = ['LedgeB', 'LedgeD', 'LedgeF']
/** The largest reach of a block, a fallen one, and a patch of rubble or cobble, in metres. */
const REACH = { ledge: 170, block: 100, rubble: 42, cobble: 80 }

/** The stone of a board: the ledges near the camera, what lies below them, and the river's. */
export function rockface(rock: Bedrock, bed: Riverbed, kit: Kit, material: Material) {
  const named = (start: string) =>
    kit.models.map((m, i) => ({ ...m, i })).filter((m) => m.name.startsWith(start))
  const ledges = named('Ledge'),
    boulders = named('Block'),
    rubble = named('Rubble'),
    cobbles = named('Cobble')
  const at = new Vector3(),
    turn = new Quaternion(),
    up = new Vector3(0, 1, 0),
    scale = new Vector3(),
    sink = new Vector3()
  function lay(x: number, z: number, size: number, heap: Heap) {
    for (const b of rock.blocks(x, z, size)) {
      const shape = Math.log(b.width / b.height)
      // The ledge that needs the least stretching, or now and then the next best.
      let best = ledges[0],
        least = Infinity
      for (const [i, m] of ledges.entries()) {
        const off =
          abs(Math.log(m.size.x / m.size.y) - shape) +
          0.95 * roll(b.dice * 997, i)[0] +
          0.7 * abs((SPURS.includes(m.name) ? 1 : 0) - b.worn)
        if (off < least) {
          least = off
          best = m
        }
      }
      sink.set(-Math.sin(b.yaw), -0.1, -Math.cos(b.yaw)).multiplyScalar(b.depth - 0.35)
      heap.put(
        best.i,
        at.set(b.x, b.y, b.z),
        turn.setFromAxisAngle(up, b.yaw),
        scale.set(b.width, b.height, b.depth),
        REACH.ledge * (0.86 + 0.14 * b.dice),
        sink,
      )
    }
    for (const f of rock.fallen(x, z, size)) {
      const large = f.dice > 0.66
      const kind = large ? boulders : rubble
      const model = kind[floor(f.dice * 977) % kind.length]
      const s = large ? f.size * 0.9 : 0.8 + 0.5 * f.size
      // A block has sunk into the soil by a fifth of its height and rarely lies level.
      heap.put(
        model.i,
        at.set(f.x, f.y - (large ? 0.17 * s : 0.04), f.z),
        turn.setFromAxisAngle(up, f.yaw),
        scale.setScalar(s),
        (large ? REACH.block : REACH.rubble) * (0.7 + 0.3 * fract(f.dice * 31.7)),
        sink.set(0, large ? -1.1 * s : -0.25, 0),
        undefined,
        1,
        f.fall,
      )
    }
    for (const b of bed.within(x, z, size))
      heap.put(
        boulderOf(kit.models, b),
        at.set(b.x, b.y, b.z),
        turn.setFromAxisAngle(up, b.yaw),
        scale.setScalar(b.size),
        REACH.ledge * (0.8 + 0.2 * b.dice),
        sink.set(0, -b.size, 0),
        1.2 * b.size,
        1.1 + b.size,
      )
    for (const c of bed.cobbles(x, z, size))
      heap.put(
        cobbles[floor(c.dice * 977) % cobbles.length].i,
        at.set(c.x, c.y, c.z),
        turn.setFromAxisAngle(up, c.yaw),
        scale.setScalar(c.size),
        REACH.cobble * (0.6 + 0.4 * fract(c.dice * 31.7)),
        sink.set(0, -0.25, 0),
      )
  }
  return new Scatter('Sandstone', {
    kit,
    material,
    cell: 16,
    reach: REACH.ledge,
    near: [15, 46],
    room: [60, 220, 800],
    shadows: 2,
    compact: true,
    order: 1,
    height: (x, z) => rock.height(x, z),
    lay,
  })
}
