import type { Vector3 } from 'three'
import { type VillageKind, villageFootprints } from '../village/index.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, min, PI, random, sin, smooth } from '../world/math.ts'
import { Cover, type Fir } from './cover.ts'
import { Crags, type Ledges } from './crags.ts'
import { type Plant, planting, woodlandKind } from './planting.ts'
import type { Spans } from './spans.ts'
import { type Rock, rocks } from './stones.ts'
import type { Wires } from './wires.ts'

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
/** The share of an arm that may run along the train, 37 degrees off its nose, before it costs. */
const QUARTER = 0.8
/** From this tilt up, in radians, a look down on the train costs more. */
const STEEP = 0.5
/** Seconds between looks round for a better place. */
const LOOK = 0.25
/** Seconds before it looks all round again from a place that was the best to be had. */
const AGAIN = 0.7
/** How much better another place has to be before the lens moves there. */
const MOVE = 0.8
/** A bridge brings the lens no nearer than this, in metres. That close it passes under the deck. */
const NEAREST = 9
/** How far to the side of the line a lens still passes between the piers of a bridge, in metres. */
const ASIDE = 2.6
/** The engine's middle, where the arm hangs, from rail top. */
const MIDDLE = 1.85

/** Where a chase arm is, relative to where the player left it. */
export type Arm = { swing: number; lift: number; reach: number }
const REST: Arm = { swing: 0, lift: 0, reach: 1 }

/** Where the engine will be shortly, and the way it will head there. */
export type Ahead = Pick<Chase, 'anchor' | 'tangent' | 'side'>

const between = (a: Ahead, b: Ahead, t: number): Ahead => ({
  anchor: a.anchor.clone().lerp(b.anchor, t),
  tangent: a.tangent.clone().lerp(b.tangent, t).normalize(),
  side: a.side.clone().lerp(b.side, t).normalize(),
})

export type Chase = {
  ahead: readonly Ahead[]
  /** Where the engine will be all the way to and through a bridge over the line, if one is near. */
  beneath: readonly Ahead[]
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
  /** How much better the engine looks from its side than from ahead, from 0 to 1. */
  flank: number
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
  private readonly crags?: Crags
  readonly spans?: Spans
  private readonly wires?: Wires
  /** Where the chase arm is now and where it is going. */
  private arm = { ...REST }
  private goal = { ...REST }
  private since = 0
  private held = 0
  /** Seconds since the last look all round, and the score of the best place it found. */
  private sought = 0
  private found = 0
  /** How many looks in a row have found the player's own arm clear. */
  private clear = 0
  /** A look all round under way, and the best place it has come by. */
  private hunt?: { swings: number[]; next: number; best: Arm; least: number }
  private slope = 0
  private pull = 1
  /** The share of the arm that keeps the lens on the train's side of a bridge. */
  private shy = 1
  /** How far the lens has risen to look over firs. */
  private risen = 0
  /** The lens from the train, a frame ago. */
  private last?: Vector3
  constructor(field: Field, growth?: Growth, ledges?: Ledges, spans?: Spans, wires?: Wires) {
    this.field = field
    this.spans = spans
    this.wires = wires
    if (ledges) this.crags = new Crags(ledges)
    this.tops = field.heights.slice()
    const { pieces, land } = field.layout
    const firs: Fir[] = []
    for (const p of pieces) {
      const { kind, scale, x, z, yaw, lift } = p
      const base = field.at(x, z) + lift
      // The woods' own trees are in the cover, as crowns rather than as ground.
      if (woodlandKind(kind, land === 'appalachian')) continue
      if (kind === 'pine' || kind === 'larch' || kind === 'birch') {
        const broad = kind === 'birch'
        const rng = random(p.seed)
        // The snowy stands close in on the line. As ground they would wall it in on both sides,
        // and the lens would hang over the roof. As trees there is a way to look past them.
        if (land === 'winter' && !broad) {
          const h = (0.8 + rng() * 0.44) * scale
          firs.push({ x, y: base - 0.17, z, h, w: (0.77 + rng() * 0.51) * scale })
          continue
        }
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
        const lot: { width: number; walls?: number; depth: number; height: number } =
          villageFootprints[kind as VillageKind]
        const { width: across, walls: width = across, depth, height } = lot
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
    this.cover = new Cover(
      growth?.plants ?? planting(field, pieces),
      growth?.stones ?? rocks(field, pieces),
      firs,
    )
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
  /**
   * Whether ground, a building, a ledge or the woods stand between a mark and the lens. What
   * grows on a bank stands `verge` metres higher than its ground, past the ballast of the mark.
   */
  hides(mark: Vector3, lens: Vector3, verge = 0) {
    const dx = lens.x - mark.x,
      dy = lens.y - mark.y,
      dz = lens.z - mark.z
    const flat = hypot(dx, dz)
    for (let d = 2; d < flat; d += 1.5) {
      const t = d / flat
      const over = d > 4 ? verge : 0
      if (this.field.at(mark.x + dx * t, mark.z + dz * t, this.tops) + over > mark.y + dy * t)
        return true
    }
    return this.cover.hides(mark, lens) || !!this.crags?.hides(mark, lens)
  }
  /** Make ready, a little each frame, what lines of sight round the engine will cross. */
  warm(engine: Vector3) {
    this.crags?.warm(engine)
  }
  /** Whether a lens here would be in leaves or rock, or close enough to see little else. */
  crowds(lens: Vector3) {
    return this.cover.crowds(lens) || !!this.crags?.crowds(lens)
  }
  /** The weighted share of the marks a lens cannot see. */
  hidden(marks: readonly Mark[], lens: Vector3, verge = 0) {
    let lost = 0,
      all = 0
    for (const { point, weight } of marks) {
      all += weight
      if (this.hides(point, lens, verge)) lost += weight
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
    to.set(anchor.x + u * span, anchor.y + length * sin(angle), anchor.z + v * span)
    // A player may still bring the lens down between the masts, or right up to the engine.
    const share = smooth(0.08, 0.18, chase.elevation) * smooth(6.5, 8.5, length)
    if (this.wires && share) {
      const short = this.wires.floor(to.x, to.z, anchor.y - MIDDLE) - to.y
      if (short > 0) to.y += short * share
    }
    return to
  }

  /** The share of an arm that keeps the lens on this side of any bridge. */
  private shyness(chase: Chase, u: number, v: number, angle: number, length: number) {
    if (!this.spans || length <= NEAREST) return 1
    const lens = this.place(chase, u, v, angle, length, this.spare(chase.anchor))
    return max(NEAREST / length, this.spans.free(chase.anchor, lens))
  }

  /** How surely a bridge stands closer to the engine than the lens can come, now and shortly. */
  private walledOff(chase: Chase, arm: Arm) {
    if (!this.spans) return 0
    let most = 0
    for (const [i, there] of [chase, ...chase.ahead].entries()) {
      const { u, v, length, tilt } = this.boom({ ...chase, ...there }, arm.swing, arm.reach)
      const at = { ...chase, ...there }
      const lens = this.place(at, u, v, tilt + arm.lift, length, this.spare(chase.anchor))
      if (this.spans.free(at.anchor, lens, true) * length < NEAREST) most = max(most, i > 1 ? 0.5 : 1)
    }
    return most
  }

  /** How much of the arm a bridge over the line takes at the worst place on the way through. */
  private pinched(chase: Chase, arm: Arm) {
    let free = 1
    if (this.spans)
      for (const there of chase.beneath) {
        const at = { ...chase, ...there }
        const { u, v, length, tilt } = this.boom(at, arm.swing, arm.reach)
        const lens = this.place(at, u, v, tilt + arm.lift, length, this.spare(chase.anchor))
        free = min(free, this.spans.free(at.anchor, lens, true))
      }
    return 1 - free
  }

  /** The share of the train that the woods will hide from an arm shortly. */
  private veiled(chase: Chase, arm: Arm) {
    let most = 0
    let from: Ahead = chase
    const way = chase.ahead.flatMap((next) => {
      const half = between(from, next, 0.5)
      from = next
      return [half, next]
    })
    for (const there of way) most = max(most, this.masked({ ...chase, ...there }, arm, arm.lift))
    return most
  }

  /** The share of the train, nose to tail of the engine, that firs hide from an arm. */
  private masked(chase: Chase, arm: Arm, lift: number) {
    const { u, v, length, tilt } = this.boom(chase, arm.swing, arm.reach)
    const angle = max(tilt, min(tilt + lift, CLIMB))
    const lens = this.place(chase, u, v, angle, length, this.spare(chase.anchor))
    if (this.cover.crowds(lens)) return 1
    const marks = [-6, 0, 6].map((d) => chase.anchor.clone().addScaledVector(chase.tangent, d))
    return marks.filter((mark) => this.cover.veils(mark, lens)).length / marks.length
  }

  /**
   * How much higher the lens has to be to look over the firs that come between, now and in the next
   * second. On its way round, an arm passes stands that neither end of the swing has before it.
   */
  private rise(chase: Chase) {
    const [next] = chase.ahead
    if (!this.cover.wooded || !next || chase.beneath.length) return 0
    const { arm } = this
    const soon = [0, 0.2, 0.45].map((t) => ({ ...chase, ...between(chase, next, t) }))
    let rise = 0
    while (rise < CLIMB && soon.some((there) => this.masked(there, arm, arm.lift + rise))) rise += 0.1
    return rise
  }

  /** Seconds an arm stays out before it comes home. Between two stands of firs it is not worth it. */
  private get settle() {
    return this.cover.wooded ? 3 : 1
  }

  /** The score that will not wait for that. A lens that can look over the firs has time to wait. */
  private get urgent() {
    return this.cover.wooded ? 12 : 5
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
    let over = 0,
      climb = 0
    for (const [i, next] of chase.ahead.entries()) {
      const there = { ...chase, ...next, speed: 0 }
      const { u, v, length, tilt } = this.boom(there, arm.swing, arm.reach)
      const required = this.required(there, u, v, length)
      const sure = i ? 0.7 : 1
      over = max(over, (required - max(CLIMB, tilt)) * sure)
      climb = max(climb, (required - max(STEEP, tilt)) * sure)
    }
    // Out of the firs the open side is there to be had. An arm that waits to leave them until
    // a building or a bank is under it has to climb first.
    return over * 8 + (this.cover.wooded ? climb * 6 : 0)
  }

  /** How poor a place for the lens is. Nothing is lost at the player's own arm in the open. */
  private score(chase: Chase, arm: Arm, beat = Infinity) {
    const { u, v, length, tilt } = this.boom(chase, arm.swing, arm.reach)
    const home = this.boom(chase, 0, 1)
    const { tangent } = chase
    const endOn = (arm: { u: number; v: number }) => abs(arm.u * tangent.x + arm.v * tangent.z)
    let cost =
      // End on, a steam engine is a nose before a dark boiler. Its side shows in a three-quarter
      // view. A player who looks along the train keeps that view.
      chase.flank * max(0, endOn({ u, v }) - max(QUARTER, endOn(home))) * 9 +
      min(abs(arm.swing), 2) * 0.45 +
      arm.lift * 0.9 +
      (1 - arm.reach) * 1.6 +
      // From so near, the ends of the engine are out of the picture.
      max(0, 0.7 - arm.reach) * 6 +
      (chase.shaded(u, v) && !chase.shaded(home.u, home.v) ? 0.5 : 0)
    // No look along the arm can make up for a move that already costs more than the best. The
    // land comes first, for it is the quickest to ask, and the sight lines last.
    if (cost >= beat) return cost
    const required = this.required(chase, u, v, length)
    const most = max(CLIMB, tilt)
    const angle = max(tilt, min(max(tilt + arm.lift, required), CLIMB))
    // From steeply above, the side of the train is all roof and the hills are out of the picture.
    cost += max(0, angle - max(STEEP, tilt)) * 6 + max(0, required - most) * 14
    if (cost >= beat) return cost
    const shy = this.shyness(chase, u, v, angle, length)
    cost += (1 - shy) * 1.6
    if (cost >= beat) return cost
    // Before the lens is placed, for they share a vector.
    cost += this.walledOff(chase, arm) * 6
    if (cost >= beat) return cost
    cost += this.walled(chase, arm)
    if (cost >= beat) return cost
    cost += this.pinched(chase, arm) * 8
    if (cost >= beat) return cost
    if (this.cover.wooded) cost += this.veiled(chase, arm) * 6
    if (cost >= beat) return cost
    // A wall halfway round would press the lens up against the boiler on the way.
    const way = arm.swing - this.arm.swing
    if (this.last && abs(way) > 0.6) {
      const half = this.boom(chase, arm.swing - way / 2, (arm.reach + this.arm.reach) / 2)
      const steep = this.required(chase, half.u, half.v, half.length) - max(CLIMB, half.tilt)
      // A long way round takes the lens over the roof, with the wheels out of sight.
      cost += min(1.5, max(0, steep) * 8) + max(0, abs(way) - 1.4) * 0.8
      if (cost >= beat) return cost
    }
    const lens = this.place(chase, u, v, angle, length * shy, this.spare(chase.anchor))
    return (
      cost +
      // Over the wires a short arm would look down on the roof.
      max(0, Math.asin(clamp((lens.y - chase.anchor.y) / (length * shy), 0, 1)) - max(angle, 0.4)) *
        6 +
      this.hidden(chase.marks, lens) * 12 +
      (this.crowds(lens) ? 5 : 0)
    )
  }

  /**
   * Look for a better arm. `share` is how much of a look round to take now: all of it for the
   * first picture of a ride, and otherwise a little each frame, so that no frame waits for it.
   */
  private choose(chase: Chase, now: boolean, share: number) {
    let { hunt } = this
    if (!hunt) {
      if (!now && this.since < LOOK) return
      this.since = 0
      if (this.score(chase, REST, 0.05) < 0.05) {
        // In the open the arm comes home, though not the moment a gap between two trees offers.
        this.clear++
        if (now || (this.held > this.settle && this.clear > this.settle * 3)) this.goal = { ...REST }
        return
      }
      this.clear = 0
      // What the last look all round could not better is not worth another look so soon.
      const enough = this.sought < AGAIN ? max(0.6, this.found + 0.15) : 0.6
      if (!now && this.score(chase, this.goal, enough) < enough) return
      // The last turns go right round to the other side of the train.
      const across = PI - 2 * chase.bearing
      const round = Math.atan2(sin(across), cos(across))
      const swings = [...SWINGS, round, round - 0.45, round + 0.45]
      // Under a bridge the one place clear of the piers all the way is over the line ahead, as far
      // to the player's side as the opening allows.
      if (chase.beneath.length) {
        const aside = Math.asin(min(1, ASIDE / chase.length)) * (cos(chase.bearing) < 0 ? -1 : 1)
        swings.push(PI / 2 - aside - chase.bearing)
      }
      // Only a place that is better by some way is worth the move.
      const current = now ? Infinity : this.score(chase, this.goal)
      hunt = this.hunt = { swings, next: 0, best: this.goal, least: current - MOVE }
    }
    const all = hunt.swings.length * LIFTS.length * REACHES.length
    const until = min(all, hunt.next + Math.ceil(all * share))
    for (; hunt.next < until; hunt.next++) {
      const n = hunt.next
      const arm = {
        swing: hunt.swings[Math.floor(n / (LIFTS.length * REACHES.length))],
        lift: LIFTS[Math.floor(n / REACHES.length) % LIFTS.length],
        reach: REACHES[n % REACHES.length],
      }
      const score = this.score(chase, arm, hunt.least)
      if (score < hunt.least) {
        hunt.least = score
        hunt.best = arm
      }
    }
    if (until < all) return
    this.hunt = undefined
    this.sought = 0
    // The train has moved on since the look began, so the arm it has is asked again.
    const current = now ? Infinity : this.score(chase, this.goal)
    this.found = hunt.best === this.goal ? current : hunt.least
    if (
      hunt.least < current - MOVE &&
      (now || this.held > 0.8 * this.settle || current > this.urgent)
    ) {
      this.goal = { ...hunt.best }
      this.held = 0
    }
  }

  /** Forget where the chase arm went, for a new ride. */
  rest() {
    this.arm = { ...REST }
    this.goal = { ...REST }
    this.since = this.held = this.slope = this.sought = this.found = this.clear = this.risen = 0
    this.pull = this.shy = 1
    this.last = this.hunt = undefined
  }

  /**
   * Put the chase lens. It stays at the player's own arm while that sees the train. Behind a
   * crown, a ledge or a bank it swings, rises or comes closer, and it never climbs past `CLIMB`
   * to do it unless no length of arm will do.
   */
  chase(chase: Chase, dt: number, wanted: Vector3) {
    // The first look of a ride takes the best arm at once. There is no swing to see yet.
    const now = dt === 0 || !this.last
    this.since += dt
    this.held += dt
    this.sought += dt
    this.choose(chase, now, now ? 1 : dt / LOOK)
    const { arm, goal } = this
    const ease = (from: number, to: number, rate: number, most: number) =>
      now ? to : from + clamp((to - from) * (1 - Math.exp(-dt * rate)), -most * dt, most * dt)
    arm.swing = ease(arm.swing, goal.swing, 2.4, 1.3)
    arm.lift = ease(arm.lift, goal.lift, 2.4, 0.6)
    arm.reach = ease(arm.reach, goal.reach, 2.4, 0.8)
    this.risen = ease(this.risen, this.rise(chase), 3, 0.6)
    const { u, v, length: full, tilt } = this.boom(chase, arm.swing, arm.reach)
    const lift = arm.lift + this.risen
    // Halfway round, a wall may stand where neither end of the swing had one. Come in ahead of it,
    // as near as still shows the engine from end to end, and rise over the rest.
    let short = 1
    while (
      short > 0.55 &&
      full * short > 9 &&
      this.required(chase, u, v, full * short) > max(CLIMB, tilt) + 0.07
    )
      short *= 0.86
    this.pull = ease(this.pull, short, 5, 0.8)
    // A bridge is seen coming, so the lens draws in gently and is there before it.
    const steep = max(tilt + lift, this.slope)
    let near = this.shyness(chase, u, v, steep, full * this.pull)
    const next = chase.ahead[0]
    if (this.spans && next)
      for (const t of [0.5, 1]) {
        const there = { ...chase, ...between(chase, next, t) }
        const soon = this.boom(there, arm.swing, arm.reach)
        near = min(near, this.shyness(there, soon.u, soon.v, steep, soon.length * this.pull))
      }
    this.shy = ease(this.shy, near, 2, 0.3)
    const length = full * this.pull * this.shy
    const required = this.required(chase, u, v, length)
    const base = tilt + lift
    const prior = this.slope
    const eased =
      prior <= 0 || now
        ? required
        : prior + (required - prior) * (1 - Math.exp(-dt * (required > prior ? 6.5 : 2.7)))
    this.slope = max(min(base, max(CLIMB, tilt)), required - 0.075, eased)
    const share = this.shyness(chase, u, v, this.slope, length)
    this.shy *= share
    this.place(chase, u, v, this.slope, length * share, wanted).sub(chase.anchor)
    // However the ground changes under a swinging arm, the lens travels there.
    if (now || !this.last) this.last = wanted.clone()
    else {
      const step = this.trial?.copy(wanted).sub(this.last)
      if (step) wanted.copy(this.last).add(step.clampLength(0, 75 * dt))
      this.last.copy(wanted)
    }
    wanted.add(chase.anchor)
    // The eased tilt may lag a bank that a swing comes to, though never so far as into the grass.
    wanted.y = max(wanted.y, this.field.at(wanted.x, wanted.z) + 1.6)
    return arm.reach * this.pull * this.shy
  }
}
