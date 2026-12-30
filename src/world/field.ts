import { type Cursor, GAUGES, type GaugeProfile, type Point } from '../rail/types.ts'
import { bearingAt, frontAt, topAt } from './abutment.ts'
import { elevation } from './elevation.ts'
import { abs, clamp, cos, fbm, hypot, max, min, mix, noise, random, sin, smooth } from './math.ts'
import type { Kind, Layout, Placement, Stroke } from './types.ts'

export type Alignment = {
  length(id: string): number
  sample(c: Cursor): { position: Point; tangent: Point }
}
export const clearings: Partial<Record<Kind, [number, number]>> = {
  station: [10.5, 6],
  platform: [6.02, 2.55],
  chalet: [5.8, 4.9],
  church: [6.4, 9.5],
  inn: [8, 5.6],
  shed: [4.2, 3.6],
  van: [2.6, 1.3],
  depot: [18, 8.9],
  tipple: [7, 6],
  camphouse: [3.55, 5.8],
  store: [3.9, 7.6],
  chapel: [3.8, 8.6],
  tank: [3.6, 4.8],
  signal: [1.2, 0.6],
}

type Apply = (i: number, dx: number, dz: number) => void
/** Ground as strokes still being made would leave it, and the grid cells they reach. */
export type Trial = {
  heights: Float32Array
  left: number
  right: number
  top: number
  bottom: number
}
/** A one metre grid shared by the landscape mesh, scenery, camera and construction tools. */
export class Field {
  readonly layout: Layout
  readonly profile: Readonly<GaugeProfile>
  readonly stride: number
  readonly heights: Float32Array
  readonly rail: Float32Array
  readonly road: Float32Array
  readonly lane: Float32Array
  readonly cover: Float32Array
  readonly site: Float32Array
  readonly portal: Float32Array
  readonly floor: number
  private readonly terrain: string
  private readonly base: Float32Array
  private readonly gradeKey: string
  constructor(layout: Layout, graph: Alignment, previous?: Field) {
    this.layout = layout
    const gauge = layout.gauge ?? 'metre'
    this.profile = GAUGES[gauge]
    const { width: w, depth: d } = layout
    this.stride = w + 1
    const n = (w + 1) * (d + 1)
    this.terrain = JSON.stringify([w, d, layout.land])
    // Only these inputs change the cut earth. Keep a snapshot of the inputs
    // so in-place changes to the previous layout cannot hide a grade change.
    this.gradeKey = JSON.stringify([
      this.terrain,
      gauge,
      layout.strokes,
      layout.lanes,
      layout.network.nodes,
      layout.network.tracks,
      layout.pieces.filter((p) => Object.hasOwn(clearings, p.kind)),
    ])
    this.cover = new Float32Array(n)
    if (previous?.gradeKey === this.gradeKey) {
      this.base = previous.base
      this.heights = previous.heights
      this.rail = previous.rail
      this.road = previous.road
      this.lane = previous.lane
      this.site = previous.site
      this.portal = previous.portal
      this.floor = previous.floor
      return
    }
    if (previous?.terrain === this.terrain) {
      this.base = previous.base
    } else {
      this.base = new Float32Array(n)
      let i = 0
      for (let z = -d / 2; z <= d / 2; z++) {
        for (let x = -w / 2; x <= w / 2; x++) this.base[i++] = elevation(x, z, layout.land)
      }
    }
    this.heights = this.base.slice()
    this.rail = new Float32Array(n).fill(1000)
    this.road = new Float32Array(n)
    this.lane = new Float32Array(n)
    this.site = new Float32Array(n)
    this.portal = new Float32Array(n)
    for (const brush of layout.strokes) this.applyStroke(brush, this.heights)
    this.grade(graph)
    for (const { width, points } of layout.lanes ?? []) {
      for (let i = 1; i < points.length; i++) {
        const [x, z] = points[i - 1],
          [u, v] = points[i]
        const count = Math.ceil(hypot(u - x, v - z) * 1.5)
        for (let j = 0; j <= count; j++) {
          this.each(mix(x, u, j / count), mix(z, v, j / count), width / 2 + 1, (k, a, b) => {
            const f = smooth(width / 2 + 0.6, width / 2 - 0.5, hypot(a, b))
            this.lane[k] = max(this.lane[k], f)
          })
        }
      }
    }
    let lowest = layout.land === 'plain' ? 3 : -5
    for (const h of this.heights) lowest = min(lowest, h)
    this.floor = lowest - 1.45
  }
  at(x: number, z: number, values = this.heights) {
    const { width, depth } = this.layout
    const u = clamp(x + width / 2, 0, width - 0.00001),
      v = clamp(z + depth / 2, 0, depth - 0.00001)
    const a = Math.floor(u),
      b = Math.floor(v)
    const i = b * this.stride + a,
      j = i + this.stride
    return mix(mix(values[i], values[i + 1], u - a), mix(values[j], values[j + 1], u - a), v - b)
  }
  slope(x: number, z: number) {
    return hypot(this.at(x + 1, z) - this.at(x - 1, z), this.at(x, z + 1) - this.at(x, z - 1)) * 0.5
  }
  each(x: number, z: number, r: number, visit: Apply) {
    const { width, depth } = this.layout
    const left = max(0, Math.ceil(x - r + width / 2)),
      right = min(width, Math.floor(x + r + width / 2))
    const bottom = min(depth, Math.floor(z + r + depth / 2))
    for (let v = max(0, Math.ceil(z - r + depth / 2)); v <= bottom; v++) {
      for (let u = left; u <= right; u++)
        visit(v * this.stride + u, u - width / 2 - x, v - depth / 2 - z)
    }
  }
  /**
   * The ground with more strokes on it, quick enough to work out for every picture of a gesture.
   * Beside a line it holds to the formation, as the real cut does. Buildings settle only when the
   * strokes are committed and the whole field is made again.
   */
  trial(strokes: readonly Stroke[]): Trial {
    const { width, depth } = this.layout
    const heights = this.heights.slice()
    let left = width,
      right = 0,
      top = depth,
      bottom = 0
    for (const stroke of strokes) {
      const { x, z, radius } = stroke
      this.applyStroke(stroke, heights)
      left = min(left, max(0, Math.floor(x - radius + width / 2)))
      right = max(right, min(width, Math.ceil(x + radius + width / 2)))
      top = min(top, max(0, Math.floor(z - radius + depth / 2)))
      bottom = max(bottom, min(depth, Math.ceil(z + radius + depth / 2)))
    }
    for (let j = top; j <= bottom; j++)
      for (let i = j * this.stride + left; i <= j * this.stride + right; i++) {
        if (this.rail[i] >= 11) continue
        const free = smooth(this.profile.clear + 0.45, 11, this.rail[i])
        heights[i] = mix(this.heights[i], heights[i], free)
      }
    return { heights, left, right, top, bottom }
  }
  private applyStroke(stroke: Stroke, heights: Float32Array) {
    this.each(stroke.x, stroke.z, stroke.radius, (i, dx, dz) => {
      const t = smooth(stroke.radius, 0, hypot(dx, dz))
      heights[i] = clamp(mix(heights[i], stroke.target ?? heights[i] + stroke.delta, t), -12, 130)
    })
  }
  private grade(graph: Alignment) {
    const n = this.heights.length
    const { clear, ballastToe } = this.profile
    const meadow = this.layout.land === 'plain'
    const rule = new Uint8Array(n),
      along = new Float32Array(n),
      trackY = new Float32Array(n)
    for (const track of this.layout.network.tracks) {
      const len = graph.length(track.id)
      const count = Math.ceil(len * 1.6)
      const mode = track.structure === 'ground' ? 1 : track.structure === 'bridge' ? 2 : 3
      for (let j = 0; j <= count; j++) {
        const s = (j * len) / count
        const { position: p, tangent: t } = graph.sample({ track: track.id, dir: 1, s })
        this.each(p.x, p.z, meadow && mode === 3 ? 25 : 14, (i, dx, dz) => {
          const d = Math.sqrt(dx * dx + dz * dz)
          if (d >= this.rail[i]) return
          this.rail[i] = d
          trackY[i] = p.y
          rule[i] = mode
          const offset = dx * t.x + dz * t.z
          along[i] = min(s + offset, len - s - offset)
        })
      }
    }
    const w = this.stride
    for (let i = 0; i < n; i++) {
      const d = this.rail[i]
      const hill = meadow && rule[i] === 3 && along[i] >= 0
      if (d >= (hill ? 25 : 14)) continue
      const y = trackY[i] - 0.51
      // Leave a level shoulder beyond the clearance envelope, even on a steep cut.
      const weight = smooth(11, clear + 0.45, d)
      const height = this.heights[i]
      const s = along[i]
      const variation = noise((i % w) * 0.36, Math.floor(i / w) * 0.36) * 1.2
      if (rule[i] === 3 && s >= 0) {
        // Leave the hillside over the bore intact. The masonry lining fills the
        // cutaway triangles at the mouth. Its front face masks the terrain seam.
        this.portal[i] = s < 1.6 && d < clear + 0.9 ? 1 : 0
        const minRoof = y + 8.31 + variation * 0.25
        if (hill) {
          // A tunnel through a meadow needs its own hill. Keep the portal
          // lip fixed, broaden the flanks behind it and blend sculpted
          // relief into a rounded crest, never below the lining.
          const x = i % w,
            z = Math.floor(i / w)
          const ridge = fbm(x * 0.074, z * 0.074)
          const inland = smooth(0.5, 16, s)
          const width = mix(12, 21 + 3.2 * ridge, inland)
          const rise = (1.8 + 3.7 * inland + ridge * 2.6) * smooth(width - 4, 0, d)
          const cap = minRoof + rise + clamp((height - 5) * 0.27, 0, 2.7) * inland
          const bank = mix(height, max(height, cap), smooth(width, clear + 1.5, d))
          this.heights[i] = mix(
            mix(height, minRoof, smooth(13, clear + 1.9, d)),
            bank,
            smooth(0, 4, s),
          )
          continue
        }
        const cap = mix(minRoof, max(minRoof, height), smooth(3, 12, s))
        this.heights[i] = mix(height, cap, smooth(13, clear + 1.9, d))
        continue
      }
      if (rule[i] === 2) {
        const shelf = min(height, y - 1.45 - smooth(0, 8, s) * 3)
        this.heights[i] = mix(height, mix(y, shelf, smooth(0.9, 5.4, s)), weight)
      } else {
        // Shoulder width stays constant. Only the cut face receives roughness.
        this.heights[i] = mix(height, y, weight) + variation * (1 - weight) * weight * 2
        this.road[i] = smooth(clear + 1.9, ballastToe + 0.06, d)
      }
    }
    if (this.layout.land === 'appalachian' && (this.layout.gauge ?? 'metre') === 'standard')
      this.cutAbutments(graph)
    // Keep adjacent building cuts from sinking the ends of a continuous deck.
    for (const obj of this.layout.pieces) {
      if (obj.kind !== 'platform' && obj.kind !== 'station') this.levelSite(obj, trackY, rule)
    }
    for (const obj of this.layout.pieces) {
      if (obj.kind === 'platform' || obj.kind === 'station') this.levelSite(obj, trackY, rule)
    }
  }
  /**
   * Square the bank up to the masonry under each end of a steel bridge: level with the tops of its
   * parapets and wings behind them, and falling away from its face in front, so neither the hill
   * nor the spill of the embankment runs over the stone.
   */
  private cutAbutments(graph: Alignment) {
    for (const track of this.layout.network.tracks) {
      if (track.structure !== 'bridge' || track.style !== 'steel') continue
      const length = graph.length(track.id)
      const inset = bearingAt(length)
      for (const [s, way] of [
        [inset, 1],
        [length - inset, -1],
      ]) {
        const { position: p, tangent } = graph.sample({ track: track.id, dir: 1, s })
        const long = hypot(tangent.x, tangent.z) || 1
        const tx = (way * tangent.x) / long,
          tz = (way * tangent.z) / long
        this.each(p.x, p.z, 13, (i, dx, dz) => {
          const out = dx * tx + dz * tz,
            side = abs(dx * tz - dz * tx)
          // Another line that runs closer by keeps its formation.
          if (this.rail[i] < min(6, side - 0.5)) return
          const across = smooth(10.5, 7.6, side)
          const beyond = out - frontAt(side)
          const height = this.heights[i]
          // The next step of a wing is lower, and the grid is a metre wide.
          const top = p.y + topAt(side + 0.7) - 0.05
          if (beyond > -0.45) {
            // The foot of the wall shows for four metres or more before the bank covers it, and
            // from there the ground drops away steeply enough to be rock and not a heap of soil.
            const foot = top - 4.2 - 1.7 * clamp(beyond, 0, 3.4)
            const reach = across * smooth(7, 3, beyond)
            this.heights[i] = mix(height, min(height, foot), reach)
          } else if (side > 3.4) {
            const reach = across * smooth(-5.5, -2.2, beyond)
            this.heights[i] = mix(height, min(height, top), reach)
          }
        })
      }
    }
  }
  private levelSite(piece: Placement, trackY: Float32Array, rule: Uint8Array) {
    const size = clearings[piece.kind]
    if (!size) return
    const { x, z, yaw, scale } = piece
    const station = piece.kind === 'platform' || piece.kind === 'station' || piece.kind === 'depot'
    // Platform tops follow nearby rail even when the board has been sculpted.
    const i =
      Math.round(z + this.layout.depth / 2) * this.stride + Math.round(x + this.layout.width / 2)
    const y = station && rule[i] === 1 && this.rail[i] < 13.3 ? trackY[i] - 0.51 : this.at(x, z)
    const c = cos(yaw),
      s = sin(yaw)
    const { ballastToe, clear } = this.profile
    this.each(x, z, hypot(...size) * scale + 6, (i, dx, dz) => {
      const dist = max(abs(c * dx - s * dz) - size[0] * scale, abs(s * dx + c * dz) - size[1] * scale)
      this.site[i] = max(this.site[i], smooth(4, 0.3, dist))
      const amount = smooth(5, 0.4, dist) * smooth(ballastToe, clear + 0.6, this.rail[i])
      this.heights[i] = mix(this.heights[i], y, amount)
    })
  }
}
export function surfaceY(field: Field, piece: Placement) {
  return field.at(piece.x, piece.z) + piece.lift
}

/** Make the initial forest ordinary editable pieces. No random generation during load. */
export function plantValley(layout: Layout, field: Field) {
  const { width, depth } = layout
  const rng = random(layout.seed)
  let index = 0
  const spots = new Set<number>()
  for (let k = 0; k < 8200; k++) {
    const x = (rng() - 0.5) * (width - 7),
      z = (rng() - 0.5) * (depth - 7)
    const y = field.at(x, z)
    if (field.at(x, z, field.lane) > 0.04 || field.at(x, z, field.site) > 0.01 || y < -0.7 || y > 73)
      continue
    const d = field.at(x, z, field.rail)
    if (d < 4.5) continue
    const slope = field.slope(x, z)
    const chance = fbm(x / 48 + 9, z / 48 - 3) + 0.45 * noise(x / 8, z / 8)
    const rock = slope > 1.18 || y < 2.4
    if ((rock && rng() > 0.24) || slope > 2.6) continue
    // Keep the outer bend, the first camera sightline and the town square open.
    if ((abs(x - 2) < 41 && z > 71 && !rock && y > 16) || (abs(x - 121) < 45 && abs(z - 51) < 18))
      continue
    if (!rock && chance < 0.035 && rng() > 0.084) continue
    const key = Math.floor(x / 4) + Math.floor(z / 4) * 2048
    if (spots.has(key)) continue
    spots.add(key)
    const low = y < 7 || d < 6 || rng() < 0.08
    const kind = rock
      ? 'boulder'
      : low
        ? 'shrub'
        : y < 33 && noise(x / 20, z / 18) > 0.35
          ? 'birch'
          : rng() < 0.16
            ? 'larch'
            : 'pine'
    let scale = rock ? 0.44 + rng() * 0.82 : 0.54 + rng() * 0.87
    if (y > 46 && !rock) scale *= 0.68
    // Smaller, regularly cut back timber marks the boundary of the right of way.
    if (!rock && !low) scale *= 0.42 + 0.58 * smooth(5, 17, d)
    layout.pieces.push({
      kind,
      id: `wild-${index++}`,
      x,
      z,
      yaw: rng() * Math.PI * 2,
      scale,
      lift: 0,
      seed: Math.floor(rng() * 1e6),
    })
  }
}
/** Approximate local light occlusion at trunks, foundations, and the pavement. */
export function contactShadows(field: Field) {
  field.cover.fill(0)
  for (const piece of field.layout.pieces) {
    const lot = clearings[piece.kind]
    const r =
      (lot
        ? max(...lot) + 2
        : piece.kind === 'pine' || piece.kind === 'larch' || piece.kind === 'birch'
          ? 4.3
          : 2.2) * piece.scale
    const c = cos(piece.yaw),
      s = sin(piece.yaw)
    field.each(piece.x, piece.z, r * 1.42, (i, dx, dz) => {
      const f = lot
        ? smooth(
            2,
            -0.7,
            max(
              abs(c * dx - s * dz) - lot[0] * piece.scale,
              abs(s * dx + c * dz) - lot[1] * piece.scale,
            ),
          )
        : smooth(r, 0, hypot(dx, dz))
      field.cover[i] = max(field.cover[i], f * (lot ? 0.51 : 0.57))
    })
  }
}
