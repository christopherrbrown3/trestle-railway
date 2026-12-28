import type { Vector3 } from 'three'
import { type VillageKind, villageFootprints } from '../village/index.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, min, PI, random, sin, smooth } from '../world/math.ts'
import { Cover } from './cover.ts'
import { type Plant, planting, woodlandKind } from './planting.ts'
import { type Rock, rocks } from './stones.ts'

/** What the woods of a table drew, if the caller has it to hand. */
export type Growth = { plants: readonly Plant[]; stones: readonly Rock[] }
/** A part of the train to keep in sight, and how much it matters. */
export type Mark = { point: Vector3; weight: number }

/** A chase lens climbs no steeper than this. It swings round or comes closer instead. */
export const CLIMB = 0.79
/** Turns of the arm to try, in radians, after the one the player left it at. */
const SWINGS = [0, -0.35, 0.35, -0.75, 0.75, -1.25, 1.25]
const LIFTS = [0, 0.22, 0.4]
const REACHES = [1, 0.7, 0.45]
/** A face this steep is bare rock, and its ledges stand this far out from the ground. */
const STEEP = 1.05
const PROUD = 2
/** Seconds between looks round for a better place. */
const LOOK = 0.25

/** Where a chase arm is, relative to where the player left it. */
export type Arm = { swing: number; lift: number; reach: number }
const REST: Arm = { swing: 0, lift: 0, reach: 1 }

/** Where the engine will be shortly, and the way it will head there. */
export type Ahead = Pick<Chase, 'anchor' | 'tangent' | 'side'>

export type Chase = {
  ahead: readonly Ahead[]
  /** The engine, which the arm turns about. */
  anchor: Vector3
  /** From the engine to the point the player's arm hangs from, a little behind and below. */
  lead: Vector3
  /** The way the train heads and the way to its side, level. */
  tangent: Vector3
  side: Vector3
  speed: number
  /** The player's own bearing from the train, tilt and length of arm. */
  bearing: number
  elevation: number
  length: number
  marks: readonly Mark[]
  /** Whether a lens off this way of the train sees it in shadow. */
  shaded: (x: number, z: number) => boolean
}

/** Conservative heights of the scenery, computed only when a layout changes.
 * A chase lens can rise clear of a bank or swing round a crown before its near plane reaches it.
 * There is no need to make scenery disappear or cast per-triangle rays. */
export class Sight {
  readonly field: Field
  readonly tops: Float32Array
  readonly cover: Cover
  /** The ground with the ledges of its cuts, for what hides the train. */
  private readonly rock: Float32Array
  /** Where the chase arm is now and where it is going. */
  private arm = { ...REST }
  private goal = { ...REST }
  private since = 0
  private held = 0
  private slope = 0
  private pull = 1
  /** The lens from the train, a frame ago. */
  private last?: Vector3
  constructor(field: Field, growth?: Growth) {
    this.field = field
    this.tops = field.heights.slice()
    const { pieces, land } = field.layout
    this.cover = new Cover(
      growth?.plants ?? planting(field, pieces),
      growth?.stones ?? rocks(field, pieces),
    )
    for (const p of pieces) {
      const { kind, scale, x, z, yaw, lift } = p
      const base = field.at(x, z) + lift
      // The woods' own trees are in the cover, as crowns rather than as ground.
      if (woodlandKind(kind, land === 'appalachian')) continue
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
    this.rock = this.ledged()
  }
  /**
   * The ledges of a cut stand out from the ground they are painted on (see bedrock.ts). Widen
   * each steep face by that much, though never into the way of the trains.
   */
  private ledged() {
    const { field, tops } = this
    const rock = tops.slice()
    if (field.layout.land !== 'appalachian') return rock
    const { heights: h, stride, layout, profile } = field
    for (let j = PROUD; j < layout.depth - PROUD; j++)
      for (let i = PROUD; i < layout.width - PROUD; i++) {
        const at = j * stride + i
        const gx = (h[at + 1] - h[at - 1]) / 2,
          gz = (h[at + stride] - h[at - stride]) / 2
        if (hypot(gx, gz) < STEEP) continue
        for (let b = -PROUD; b <= PROUD; b++)
          for (let a = -PROUD; a <= PROUD; a++) {
            const near = at + b * stride + a
            if (field.rail[near] > profile.clear + 0.6) rock[near] = max(rock[near], h[at])
          }
      }
    return rock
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
  /** Whether ground, a building or the woods stand between a mark and the lens. */
  hides(mark: Vector3, lens: Vector3) {
    const dx = lens.x - mark.x,
      dy = lens.y - mark.y,
      dz = lens.z - mark.z
    const flat = hypot(dx, dz)
    for (let d = 2; d < flat; d += 1.5) {
      const t = d / flat
      if (this.field.at(mark.x + dx * t, mark.z + dz * t, this.rock) > mark.y + dy * t) return true
    }
    return this.cover.hides(mark, lens)
  }
  /** The weighted share of the marks a lens cannot see. */
  hidden(marks: readonly Mark[], lens: Vector3) {
    let lost = 0,
      all = 0
    for (const { point, weight } of marks) {
      all += weight
      if (this.hides(point, lens)) lost += weight
    }
    return all ? lost / all : 0
  }

  /** The tilt that clears the ground and buildings, looking a little ahead and behind. */
  private required(chase: Chase, u: number, v: number, length: number) {
    const { anchor, tangent, speed } = chase
    let required = 0
    const look = min(9, abs(speed) * 0.45)
    for (const dist of [-6, -3, 0, 3, 6, 6 + look, -6 - look]) {
      const k = abs(dist)
      const x = anchor.x + tangent.x * dist,
        y = anchor.y + tangent.y * dist,
        z = anchor.z + tangent.z * dist
      // Just out of a tunnel, what lies behind is inside the hill. It asks nothing of the lens.
      if (dist && this.field.at(x, z) > y + 1.5) continue
      const a = this.clearance(x, y, z, u, v, length)
      required = max(required, a - 0.38 * smooth(3.5, 15, k))
    }
    return required
  }

  /**
   * The arm from the engine to the lens, swung `swing` from the player's bearing and `reach` of
   * the player's length: its level direction, its length and its own tilt.
   */
  private boom(chase: Chase, swing: number, reach: number) {
    const { tangent, side, lead, bearing, elevation, length } = chase
    const flat = length * reach * cos(elevation),
      along = flat * sin(bearing + swing),
      out = flat * cos(bearing + swing)
    const x = lead.x * reach + tangent.x * along + side.x * out,
      y = lead.y * reach + tangent.y * along + length * reach * sin(elevation),
      z = lead.z * reach + tangent.z * along + side.z * out
    const planar = hypot(x, z) || 0.001
    return {
      u: x / planar,
      v: z / planar,
      length: hypot(planar, y),
      tilt: Math.atan2(y, planar),
    }
  }

  private place(chase: Chase, u: number, v: number, angle: number, length: number, to: Vector3) {
    const span = length * cos(angle),
      { anchor } = chase
    return to.set(anchor.x + u * span, anchor.y + length * sin(angle), anchor.z + v * span)
  }

  private trial?: Vector3
  private spare(like: Vector3) {
    this.trial ??= like.clone()
    return this.trial
  }
  /**
   * How far past its limit an arm would have to tilt where the engine is going. A swing begun
   * only once the wall is here would carry the lens through it, and over the top.
   */
  private walled(chase: Chase, arm: Arm) {
    let over = 0
    for (const [i, next] of chase.ahead.entries()) {
      const there = { ...chase, ...next, speed: 0 }
      const { u, v, length, tilt } = this.boom(there, arm.swing, arm.reach)
      const excess = this.required(there, u, v, length) - max(CLIMB, tilt)
      over = max(over, excess * (i ? 0.7 : 1))
    }
    return over
  }

  /** How poor a place for the lens is. Nothing is lost at the player's own arm in the open. */
  private score(chase: Chase, arm: Arm, beat = Infinity) {
    const { u, v, length, tilt } = this.boom(chase, arm.swing, arm.reach)
    const home = this.boom(chase, 0, 1)
    const cost =
      min(abs(arm.swing), 2) * 0.45 +
      arm.lift * 0.9 +
      (1 - arm.reach) * 1.6 +
      (chase.shaded(u, v) && !chase.shaded(home.u, home.v) ? 0.5 : 0)
    // No look along the arm can make up for a move that already costs more than the best.
    if (cost >= beat) return cost
    const soon = this.walled(chase, arm)
    const wanted = tilt + arm.lift
    const required = this.required(chase, u, v, length)
    const most = max(CLIMB, tilt)
    const angle = max(tilt, min(max(wanted, required), CLIMB))
    const lens = this.place(chase, u, v, angle, length, this.spare(chase.anchor))
    return (
      cost +
      this.hidden(chase.marks, lens) * 12 +
      (this.cover.crowds(lens) ? 5 : 0) +
      max(0, required - most) * 14 +
      soon * 8
    )
  }

  private choose(chase: Chase, now: boolean) {
    const rest = this.score(chase, REST)
    if (rest < 0.05) {
      // In the open the arm comes home, though not the moment a gap between two trees offers.
      if (now || this.held > 1) this.goal = { ...REST }
      return
    }
    const current = now ? Infinity : this.score(chase, this.goal)
    if (current < 0.6) return
    let best = REST,
      least = rest
    // The last turns go right round to the other side of the train.
    const across = PI - 2 * chase.bearing
    const round = Math.atan2(sin(across), cos(across))
    for (const swing of [...SWINGS, round, round - 0.45, round + 0.45])
      for (const lift of LIFTS)
        for (const reach of REACHES) {
          const arm = { swing, lift, reach }
          const score = this.score(chase, arm, least)
          if (score < least) {
            least = score
            best = arm
          }
        }
    if (least < current - 0.8 && (now || this.held > 0.8 || current > 5)) {
      this.goal = best
      this.held = 0
    }
  }

  /** Forget where the chase arm went, for a new ride. */
  rest() {
    this.arm = { ...REST }
    this.goal = { ...REST }
    this.since = this.held = this.slope = 0
    this.pull = 1
    this.last = undefined
  }

  /**
   * Put the chase lens. It stays at the player's own arm while that sees the train. Behind a
   * crown, a ledge or a bank it swings, rises or comes closer, and it never climbs past `CLIMB`
   * to do it unless no length of arm will do.
   */
  chase(chase: Chase, dt: number, wanted: Vector3) {
    const now = dt === 0
    this.since += dt
    this.held += dt
    if (now || this.since >= LOOK) {
      this.since = 0
      this.choose(chase, now)
    }
    const { arm, goal } = this
    const ease = (from: number, to: number, rate: number, most: number) =>
      now ? to : from + clamp((to - from) * (1 - Math.exp(-dt * rate)), -most * dt, most * dt)
    arm.swing = ease(arm.swing, goal.swing, 2.4, 1.3)
    arm.lift = ease(arm.lift, goal.lift, 2.4, 0.6)
    arm.reach = ease(arm.reach, goal.reach, 2.4, 0.8)
    const { u, v, length: full, tilt } = this.boom(chase, arm.swing, arm.reach)
    // Halfway round, a wall may stand where neither end of the swing had one. Come in ahead of it.
    let short = 1
    while (
      short > 0.3 &&
      full * short > 9 &&
      this.required(chase, u, v, full * short) > max(CLIMB, tilt)
    )
      short *= 0.86
    this.pull = ease(this.pull, short, 5, 0.8)
    const length = full * this.pull
    const required = this.required(chase, u, v, length)
    const base = tilt + arm.lift
    const prior = this.slope
    const next =
      prior <= 0 || now
        ? required
        : prior + (required - prior) * (1 - Math.exp(-dt * (required > prior ? 6.5 : 2.7)))
    this.slope = max(min(base, max(CLIMB, tilt)), required - 0.075, next)
    this.place(chase, u, v, this.slope, length, wanted).sub(chase.anchor)
    // However the ground changes under a swinging arm, the lens travels there.
    if (now || !this.last) this.last = wanted.clone()
    else {
      const step = this.trial?.copy(wanted).sub(this.last)
      if (step) wanted.copy(this.last).add(step.clampLength(0, 75 * dt))
      this.last.copy(wanted)
    }
    wanted.add(chase.anchor)
    return arm.reach * this.pull
  }
}
