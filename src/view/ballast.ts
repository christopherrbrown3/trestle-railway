import { Color } from 'three'
import type { GaugeProfile } from '../rail/types.ts'
import type { Field } from '../world/field.ts'
import { clamp, hypot, max, min, mix, noise, smooth } from '../world/math.ts'
import { at, type Frame, type Surface } from './parts.ts'

// Ballast on Appalachian land, as section gangs have left it: dark with oil and cinders between
// the rails, heaped a little past the tie ends, then an uneven shoulder that runs out into the
// ground beside it. Loose stones lie on the same shape (src/view/undergrowth.ts).

/** Heights below the rail: the ballast between the ties, the foot of the shoulder and the ground. */
const BED = -0.2
const BASE = -0.565
const GROUND = -0.51
/** One tile of the ballast map, in metres. */
const TILE = 1.75

type Shape = Pick<GaugeProfile, 'ballastTop' | 'ballastToe'>

/**
 * Half the section of the bed from the middle out, as metres across and metres above the rail.
 * `x`, `z` is the spot on the centre line, so tracks that meet share one shape. `loose` runs from
 * 0 on a bridge, where the ballast keeps inside its tray, to 1 on open ground.
 */
export function shoulder(
  { ballastTop: top, ballastToe: toe }: Shape,
  x: number,
  z: number,
  side: number,
  loose: number,
): [number, number][] {
  const n = (k: number, f: number) => noise(x * f + side * 31.7 + k * 9.1, z * f - k * 5.3) * loose
  const a = n(1, 0.3),
    b = n(2, 0.42),
    foot = n(3, 0.24) + 0.4 * n(4, 0.55)
  const open = (tight: number, wide: number) => mix(tight, wide, loose)
  return [
    [0, BED + 0.012 * a],
    [top * 0.62, BED - 0.004],
    [open(top - 0.1, top - 0.14), BED + 0.022 * loose + 0.018 * b],
    [open(top, top + 0.12) + 0.06 * a, BED - 0.035 * loose + 0.012 * b],
    [(top + toe) / 2 + 0.09 * b + 0.03 * loose, (BED + BASE) / 2 + 0.03 * loose + 0.03 * a],
    [open(toe - 0.06, toe) + 0.2 * foot, open(BASE + 0.03, GROUND)],
    [open(toe, toe + 0.5) + 0.26 * foot, open(BASE, BASE - 0.14)],
  ]
}

/** Metres above the rail of the ballast's surface, `across` metres out along a section. */
export function crest(line: [number, number][], across: number) {
  for (let i = 1; i < line.length; i++) {
    const [a, y] = line[i - 1],
      [b, w] = line[i]
    if (across <= b) return mix(y, w, clamp((across - a) / max(b - a, 1e-3)))
  }
  return -Infinity
}

/** From the oily middle to the clean shoulder and the dusty foot. */
const TONES = [0x9a8e80, 0xb3a798, 0xe4d9c8, 0xf4e9d8, 0xf0e4d2, 0xcdbda6, 0xb8a68e].map(
  (hex) => new Color(hex),
)
/** Brings the dark ballast map to the grey of weathered limestone. */
const LIFT = 3.15

type Bed = {
  length: number
  sample: (s: number, dir?: 1 | -1) => Frame
  /** 0 to 1 at a distance along the track, see `shoulder`. */
  loose: (s: number) => number
  /** How much light gets there. */
  light: (s: number) => number
  /** Whether the line stops at its start and at its end. */
  stops: [boolean, boolean]
}

/** Lay the ballast of one track. */
export function layBallast(set: Surface, field: Field, { length, sample, loose, light, stops }: Bed) {
  const { profile, layout } = field
  // Coal sifts down round a tipple and its piles.
  const black = layout.pieces.filter((p) => p.kind === 'tipple' || p.kind === 'coalpile')
  const soot = (x: number, z: number) =>
    black.reduce((least, p) => {
      const reach = p.kind === 'tipple' ? 26 : 9
      return min(least, mix(0.34, 1, smooth(reach * 0.3, reach, hypot(p.x - x, p.z - z))))
    }, 1)
  const count = max(2, Math.ceil(length))
  type Corner = { at: ReturnType<typeof at>; u: number; v: number; color: Color }
  const row = (s: number, end = 0): Corner[] => {
    const t = sample(s)
    const { x, z } = t.origin
    const slack = loose(s)
    const tone = LIFT * light(s) * soot(x, z)
    const corners: Corner[] = []
    for (const side of [-1, 1]) {
      const line = shoulder(profile, x, z, side, slack)
      const half = line.map(([across, up], i) => {
        const patch = 1 + 0.13 * noise(x * 0.35 + i * 7.7, z * 0.35 + side * 3.1)
        // Past the last tie the bed slopes down to the ground across its whole width.
        const run = end * (profile.ballastToe - profile.ballastTop + 0.3)
        return {
          at: at(t, side * across, end ? BASE - 0.14 * slack : up, run),
          u: (s + run) / TILE,
          v: (side * across) / TILE,
          color: TONES[i].clone().multiplyScalar(tone * patch),
        }
      })
      if (side < 0) corners.push(...half.reverse())
      else corners.push(...half.slice(1))
    }
    return corners
  }
  const rows = Array.from({ length: count + 1 }, (_, i) => row((i * length) / count))
  if (stops[0]) rows.unshift(row(0, -1))
  if (stops[1]) rows.push(row(length, 1))
  set.sheet(rows)
}
