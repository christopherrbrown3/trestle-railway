import type { Vector3 } from 'three'
import { type VillageKind, villageFootprints } from '../village/index.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, min, random, sin, smooth } from '../world/math.ts'

/** Conservative heights of the scenery, computed only when a layout changes.
 * A chase lens can rise clear of a bough before its near plane reaches it.
 * There is no need to make scenery disappear or cast per-triangle rays. */
export class Sight {
  readonly field: Field
  readonly tops: Float32Array
  constructor(field: Field) {
    this.field = field
    this.tops = field.heights.slice()
    for (const p of field.layout.pieces) {
      const { kind, scale, x, z, yaw, lift } = p
      const base = field.at(x, z) + lift
      if (kind === 'pine' || kind === 'larch' || kind === 'birch') {
        const broad = kind === 'birch'
        const rng = random(p.seed)
        const height = (0.8 + rng() * 0.44) * scale * 10.85
        const radius = (0.77 + rng() * 0.51) * scale * (broad ? 4.6 : 3.2)
        field.each(x, z, radius + 1, (i, dx, dz) => {
          // Expand each crown by one sample so that interpolating the
          // metre grid between cells cannot cut the tip off a narrow fir.
          const k = max(0, hypot(dx, dz) - 1) / radius
          if (k > 1.18) return
          const factor = broad ? 1 - 0.29 * k * k : 1 - 0.59 * k
          this.tops[i] = max(this.tops[i], base + factor * height)
        })
      } else if (Object.hasOwn(villageFootprints, kind)) {
        const { width, depth, height } = villageFootprints[kind as VillageKind]
        if (height * scale < 3) continue
        const c = cos(yaw),
          s = sin(yaw)
        field.each(x, z, hypot(width, depth) * scale * 0.5 + 1, (i, dx, dz) => {
          const u = abs(dx * c - dz * s),
            v = abs(dx * s + dz * c)
          if (u < width * 0.5 * scale + 0.5 && v < depth * 0.5 * scale + 0.5)
            this.tops[i] = max(this.tops[i], base + height * scale)
        })
      }
    }
  }
  /** Minimum upward pitch of a fixed-length arm. At a cliff we can either
   * clear its crest or bring the lens in front of it, whichever comes first. */
  clearance(x: number, y: number, z: number, dx: number, dz: number, length: number) {
    const { width, depth } = this.field.layout
    let required = 0
    for (let d = 2.3; d < length; d += min(1.45, 0.45 + d * 0.054)) {
      const u = x + dx * d,
        v = z + dz * d
      if (abs(u) >= width * 0.5 - 1.2 || abs(v) >= depth * 0.5 - 1.2) {
        required = max(required, Math.acos(clamp((d - 1.4) / length)))
        break
      }
      if (d > length * cos(required) + 1.5) break
      const r = min(1.9, d * 0.18)
      const height = max(
        this.field.at(u, v, this.tops),
        this.field.at(u + r * dz, v - r * dx, this.tops),
        this.field.at(u - r * dz, v + r * dx, this.tops),
      )
      const top = height - y + 1.25
      if (top > 0)
        required = max(required, min(Math.atan2(top, d), Math.acos(clamp((d - 1.45) / length))))
    }
    return min(required, 1.46)
  }
  /** Project the desired position onto the clear part of its vertical arc.
   * Sampling ahead and behind damps quick changes at the edge of a cutting. */
  aim(anchor: Vector3, wanted: Vector3, tangent: Vector3, speed: number, prior: number, dt: number) {
    const dx = wanted.x - anchor.x,
      dz = wanted.z - anchor.z,
      dy = wanted.y - anchor.y
    const planar = hypot(dx, dz) || 0.001
    const length = hypot(planar, dy),
      u = dx / planar,
      v = dz / planar
    const base = Math.atan2(dy, planar)
    let required = base
    const look = min(9, abs(speed) * 0.45)
    for (const dist of [-6, -3, 0, 3, 6, 6 + look, -6 - look]) {
      const k = abs(dist)
      const x = anchor.x + tangent.x * dist,
        y = anchor.y + tangent.y * dist,
        z = anchor.z + tangent.z * dist
      const a = this.clearance(x, y, z, u, v, length)
      required = max(required, a - 0.38 * smooth(3.5, 15, k))
    }
    const next =
      prior <= 0 || dt === 0
        ? required
        : prior + (required - prior) * (1 - Math.exp(-dt * (required > prior ? 6.5 : 2.7)))
    const angle = max(base, required - 0.075, next)
    const span = length * cos(angle)
    wanted.set(anchor.x + u * span, anchor.y + length * sin(angle), anchor.z + v * span)
    return angle
  }
}
