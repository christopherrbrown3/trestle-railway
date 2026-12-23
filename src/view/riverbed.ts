import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Field } from '../world/field.ts'
import { max, min, noise, PI, sin, smooth } from '../world/math.ts'
import { type Kit, outline } from './scatter.ts'
import type { Ways } from './ways.ts'

// The stones of an Appalachian river, modelled in Blender (tools/scenery/rock.py). Boulders
// stand in the shallows in gardens where the bed runs rough, tall enough to break the surface,
// and cobbles pave the bars along the edge. The water lies at height zero.

const fract = (x: number) => x - Math.floor(x)
function roll(a: number, b: number): [number, number, number] {
  const n = sin(a * 91.3 + b * 247.9) * 43758.5453
  return [fract(n), fract(n * 7.13), fract(n * 53.71)]
}

export type Stone = { x: number; y: number; z: number; yaw: number; size: number; dice: number }

/** The height of a boulder of size one, and how deep into its bed each one has sunk. */
const TALL = 0.85
const SUNK = 0.2
/** Metres between the places where a boulder may stand. */
const STEP = 3.4

export class Riverbed {
  private readonly field: Field
  private readonly ways: Ways
  readonly boulders: Stone[] = []
  constructor(field: Field, ways: Ways) {
    this.field = field
    this.ways = ways
    const { width, depth } = field.layout
    for (let j = 0; j * STEP < depth; j++)
      for (let i = 0; i * STEP < width; i++) {
        const [a, b, c] = roll(i + 0.5, j + 0.25)
        const x = (i + a) * STEP - width / 2,
          z = (j + b) * STEP - depth / 2
        const y = this.shallow(x, z)
        if (y === undefined || y > 0.3) continue
        // Rough water comes in reaches, with quiet pools between.
        const garden = smooth(-0.15, 0.55, noise(x * 0.028 + 4.1, z * 0.028 - 8.7))
        if (c > 0.1 + 0.66 * garden) continue
        const dice = fract(c * 173.1)
        // Only the big ones reach the surface from a deeper bed.
        const size = max(0.7 + dice * dice, (0.32 + 0.35 * b - y) / (TALL * (1 - SUNK)))
        if (size > 2.1 || !this.put(x, z, size, dice)) continue
        // Smaller ones have lodged against it.
        for (let k = 0; k < 4; k++) {
          const [d, e, f] = roll(i * 3.1 + k, j * 7.7 - k)
          const away = size * 1.1 + 1.5 * d
          const px = x + Math.cos(e * 6.28) * away,
            pz = z + sin(e * 6.28) * away
          const need = (0.2 + 0.2 * d - field.at(px, pz)) / (TALL * (1 - SUNK))
          const small = max(0.3 + 0.45 * f * f, need)
          if (small < 1.1) this.put(px, pz, small, d)
        }
      }
  }

  /** The height of the bed where it is shallow enough for a stone to show, and no cliff. */
  private shallow(x: number, z: number) {
    const { field } = this
    const { width, depth } = field.layout
    if (Math.abs(x) > width / 2 - 3 || Math.abs(z) > depth / 2 - 3) return
    const y = field.at(x, z)
    if (y < -1.3 || y > 0.8 || field.slope(x, z) > 0.8) return
    return y
  }

  private put(x: number, z: number, size: number, dice: number) {
    const y = this.shallow(x, z)
    if (y === undefined) return false
    const foot = y - SUNK * TALL * size,
      top = foot + TALL * size
    // One that would lie just under the surface is no use to anybody.
    if (top < 0.16) return false
    if (this.ways.gap(x, foot, z, top) < this.field.profile.clear + size) return false
    this.boulders.push({ x, y: foot, z, yaw: fract(dice * 57.3) * 2 * PI, size, dice })
    return true
  }

  /** Patches of cobble on the bars within a cell. */
  cobbles(x0: number, z0: number, size: number): Stone[] {
    const found: Stone[] = []
    const step = 1.25
    const n = Math.round(size / step)
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const [a, b, c] = roll(x0 + i + 0.7, z0 + j + 0.3)
        const x = x0 + ((i + a) * size) / n,
          z = z0 + ((j + b) * size) / n
        const y = this.shallow(x, z)
        if (y === undefined) continue
        // Thickest at the water's edge, gone where the bank climbs or the bed drops away.
        const edge = smooth(-0.75, -0.15, y) * smooth(0.75, 0.2, y)
        const bar = 0.5 + 0.7 * noise(x * 0.06 - 3.3, z * 0.06 + 6.1)
        if (c > edge * max(0.12, min(1, bar))) continue
        if (this.ways.gap(x, y, z) < this.field.profile.ballastToe + 0.6) continue
        if (this.field.at(x, z, this.field.site) > 0.1) continue
        const dice = fract(c * 91.7)
        found.push({ x, y, z, yaw: a * 2 * PI, size: 0.75 + 0.6 * dice, dice })
      }
    return found
  }

  /** The boulders whose middle lies in a cell. */
  within(x0: number, z0: number, size: number) {
    return this.boulders.filter((b) => b.x >= x0 && b.x < x0 + size && b.z >= z0 && b.z < z0 + size)
  }
}

/** Which of the boulders in a kit a stone is drawn with. */
export const boulderOf = (names: { name: string }[], stone: Stone) => {
  const all = names.flatMap(({ name }, i) => (name.startsWith('Boulder') ? [i] : []))
  return all[Math.floor(stone.dice * 977) % all.length]
}

/** Plain copies of the boulders, so the river knows where to foam round them. */
export function standing(bed: Riverbed, kit: Kit) {
  const up = new Vector3(0, 1, 0)
  const places = new Map<number, Matrix4[]>()
  for (const b of bed.boulders) {
    const model = boulderOf(kit.models, b)
    const place = new Matrix4().compose(
      new Vector3(b.x, b.y, b.z),
      new Quaternion().setFromAxisAngle(up, b.yaw),
      new Vector3().setScalar(b.size),
    )
    places.set(model, [...(places.get(model) ?? []), place])
  }
  return [...places].map(([model, list]) => outline(kit, model, 2, list))
}
