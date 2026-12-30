import { PerspectiveCamera, type Vector3 } from 'three'
import type { Cursor, RailGraph, Train, VehiclePose } from '../rail/index.ts'
import { STOCK } from '../rail/types.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, min, mix, PI, sin, smooth } from '../world/math.ts'
import { Bedrock } from './bedrock.ts'
import { Bores, CROSSING, lagOf, shows, type Watch, watch } from './bores.ts'
import type { Ledges } from './crags.ts'
import { asV, v, Y } from './parts.ts'
import { type Growth, type Mark, Sight } from './sight.ts'
import { EVENING } from './sky.ts'
import { Spans } from './spans.ts'
import { Ways } from './ways.ts'
import { Wires } from './wires.ts'

export const views = ['follow', 'cab', 'trackside', 'overview', 'macro'] as const
export type View = (typeof views)[number]
export const viewNames = {
  follow: 'Follow',
  cab: 'Driver’s cab',
  trackside: 'Trackside',
  overview: 'Overview',
  macro: 'Close-up',
}
export type Target = { train: Train; pose: VehiclePose; eye: Vector3; tail?: VehiclePose }
/** The overview's field of view, in degrees. */
const LENS = 46
/** How the overview looks at Appalachian land on a wide screen: radians, a share of the
 * board's width aside to centre its near corner, and metres up. */
export const VISTA = { bearing: 0.4, elevation: 0.39, aside: -0.028, aim: 0 }
type Trackside = {
  position: Vector3
  last: number
  passed: boolean
  /** Seconds this post has stood, and for how long of late it has not seen the engine. */
  age: number
  lost: number
  /** Whether the post stands inside a tunnel. */
  bored: boolean
}
/** Places to try for a lineside post: metres out from the line and metres higher. */
const OUT = [10.3, 7.2, 14.5]
const RAISE = [0, 3.5, 8]
/** How far above the rail the wheels of an engine have to show in Follow, in metres. */
const RAIL = 0.4
/** How far a pan slides Close-up along its train, in metres, before the lens lets the train go. */
const LEASH = 12
/** How near a bridge over the line has to be for a chase lens to make ready for it, and how far past
 * the engine it then looks, so as to be clear until the train is through. In metres. */
const READY = 60
const APPROACH = Array.from({ length: 13 }, (_, i) => i * 6)
/** Seconds a change of view takes, and how far the lens clears the woods when it crosses a hill. */
const CHANGE = 0.88
const OVER = 15
/** On the way it looks this far below its own height, in metres, and focuses this far off. */
const VIEW = 8
const AFAR = 70
const smoothStep = (k: number, dt: number) => 1 - Math.exp(-dt * k)
function look(offset: number, tilt: number, distance: number) {
  const along = distance * cos(tilt)
  return v(along * sin(offset), distance * sin(tilt), along * cos(offset))
}
/**
 * The Northern's driver leans to the side window: metres outboard of and above the model's `Eye`
 * marker, and the turn of the head in radians (right is positive). At the marker the boiler and
 * the front post leave only a slit of road, and two gauges fill a third of the picture. From here
 * the line runs ahead past the boiler and the speedometer stays in view.
 */
const LEAN = { side: 0.34, up: 0.04, turn: -0.1 }
/** Moves a single physical lens. No camera is attached to a fixed scene path. */
export class Cameras {
  readonly camera = new PerspectiveCamera(34, 1, 0.22, 1550)
  readonly subject = v()
  readonly focusAt = v()
  private position = v()
  private wanted = v()
  private initialized = false
  private aim = v()
  private bearing = 0.6
  private elevation = 0.295
  private distance = 44
  private fov = 34
  private head = 0
  private pitch = -0.235
  private cabFov = 61
  private post?: Trackside
  private lastView: View = 'follow'
  private transition = 0
  /** How long the transition under way takes, and how high it arches. */
  private span = CHANGE
  private arch = 0
  private bores?: { graph: RailGraph; tunnels: Bores }
  /** The end of a tunnel that Follow watches from outside, or the cab. */
  private watch?: Watch
  private from = v()
  private fromAim = v()
  private fromFov = 34
  private sight?: Sight
  /** The woods of the table, so a lens can look round them. Without it they are worked out. */
  woods?: Growth
  /** The quarry that cuts the board's ledges. Without it one like it is made. */
  ledges?: Ledges
  inCab = false
  /** Fraction of the picture reserved for the operating controls. */
  cabInset = 0
  private priorTangent = v(1)
  private lastTarget = v()
  private distanceToTrain = 50
  private lookAhead = 0
  private fit?: { aspect: number; build: boolean }
  /** The train the lens is with. */
  private driven?: string
  /** Whether Close-up goes along with the train, and how far a pan has moved it off the engine. */
  private riding = false
  private shift = v()
  /** Set while a new follow view has still to choose the side of the train the sun lights. */
  private choosing = false
  view: View = 'follow'
  focus = 45
  aperture = 5.4
  blur = 5.4
  focusOverride = 0
  get range() {
    return this.distance
  }
  get radius() {
    return this.camera.position.distanceTo(this.subject)
  }
  get free() {
    return this.view === 'overview' || (this.view === 'macro' && !(this.riding && this.inCab))
  }
  /** Whether the lens hangs on an arm from the train. */
  private get chasing() {
    return this.view === 'follow' || (this.view === 'macro' && this.riding)
  }
  private frame(field: Field) {
    const { width, depth } = field.layout
    const vertical = this.camera.aspect < 0.87
    const span = vertical ? depth : width,
      along = vertical ? width : depth
    return max((span / max(0.26, this.camera.aspect)) * (vertical ? 1.47 : 1.4), along * 1.56)
  }
  /**
   * The distance at which the whole board just fits a lens looking the way `bearing` and
   * `elevation` say: the lip of its fascia, and the land as it has been shaped, with a tree on it.
   */
  private whole({ layout: { width, depth }, heights, stride, floor }: Field) {
    const back = look(this.bearing, this.elevation, 1)
    const right = Y.clone().cross(back).normalize()
    const up = back.clone().cross(right)
    const high = Math.tan((LENS * PI) / 360) * 0.94
    const wide = high * this.camera.aspect
    const { x: cx, y: cy, z: cz } = this.focusAt
    let far = 0
    const hold = (px: number, py: number, pz: number) => {
      const x = px - cx,
        y = py - cy,
        z = pz - cz
      const aside = abs(x * right.x + y * right.y + z * right.z) / wide
      const above = abs(x * up.x + y * up.y + z * up.z) / high
      far = max(far, x * back.x + y * back.y + z * back.z + max(aside, above))
    }
    for (const x of [-width / 2, width / 2])
      for (const z of [-depth / 2, depth / 2]) hold(x, min(-20, floor), z)
    for (let i = 0; i < heights.length; i++)
      hold((i % stride) - width / 2, heights[i] + 20, Math.floor(i / stride) - depth / 2)
    return far
  }
  private fitBoard(field: Field, build: boolean) {
    const { aspect } = this.camera
    this.fit = { aspect, build }
    this.bearing = aspect < 0.87 ? PI * 0.5 : build ? 0 : 0.058
    this.elevation = build ? 1.46 : 1.02
    this.distance = this.frame(field) * (build ? 0.98 : 1)
    this.focusAt.set(0, field.layout.land === 'plain' ? 5 : 22, 0)
    // Appalachian land is seen as its makers would photograph it: low enough for the sun to show
    // the face of the viaduct, and for the ridges to stand behind the board.
    if (!build && aspect >= 0.87 && field.layout.land === 'appalachian') {
      this.bearing = VISTA.bearing
      this.elevation = VISTA.elevation
      this.focusAt.set(field.layout.width * VISTA.aside, VISTA.aim, 0)
      this.distance = this.whole(field)
    }
  }
  reset(field: Field, hasTrain: boolean) {
    this.initialized = false
    this.set(hasTrain ? 'follow' : 'overview', field, true)
  }
  set(next: View, field: Field, instant = false) {
    this.post = undefined
    this.lastView = this.view
    this.view = next
    this.from.copy(this.camera.position)
    this.fromAim.copy(this.subject)
    this.fromFov = this.camera.fov
    this.transition =
      instant || !this.initialized || next === 'cab' || this.lastView === 'cab' ? 0 : CHANGE
    this.span = CHANGE
    this.arch = 0
    this.watch = undefined
    this.focusOverride = 0
    this.sight?.rest()
    this.lookAhead = 0
    this.fit = undefined
    this.riding = next === 'macro' && field.layout.trains.length > 0
    this.shift.set(0, 0, 0)
    this.choosing = this.chasing && field.layout.land === 'appalachian'
    if (next === 'overview') {
      this.fitBoard(field, false)
    } else if (next === 'macro') {
      this.bearing = 0.52
      this.elevation = 0.22
      this.distance = 21
      this.focusAt.copy(this.lastTarget)
      if (!field.layout.trains.length) this.focusAt.set(0, field.at(0, 0) + 1, 0)
    } else if (next === 'follow') {
      this.distance = 44
      this.bearing = 0.6
      this.elevation = 0.295
    } else if (next === 'cab') {
      this.head = 0
      this.pitch = -0.235
      this.cabFov = 61
    }
  }
  build(field: Field) {
    this.set('overview', field)
    this.fitBoard(field, true)
  }
  /** Cut to a train just chosen. A flight would cross the hills with neither train in sight. */
  private board(field: Field) {
    this.initialized = false
    this.transition = this.arch = 0
    this.watch = this.post = undefined
    this.sight?.rest()
    this.shift.set(0, 0, 0)
    this.choosing = field.layout.land === 'appalachian'
  }
  /** Let the train go on alone. Close-up stays where it is, to study the spot it looks at. */
  private alight() {
    if (!this.riding) return
    this.riding = false
    this.focusAt.add(this.shift)
    const arm = this.camera.position.clone().sub(this.focusAt)
    this.distance = arm.length()
    this.bearing = Math.atan2(arm.x, arm.z)
    this.elevation = Math.asin(clamp(arm.y / max(0.001, this.distance), -1, 1))
  }
  center(point: Vector3, range?: number) {
    this.alight()
    this.fit = undefined
    this.focusAt.copy(point)
    if (range) this.distance = range
  }
  turn(dx: number, dy: number) {
    this.fit = undefined
    if (this.view === 'cab') {
      this.head = clamp(this.head - dx * 0.0032, -1.46, 1.46)
      this.pitch = clamp(this.pitch + dy * 0.0032, -0.73, 0.39)
    } else if (this.view === 'trackside') {
      this.post = undefined
      this.bearing = dx > 0 ? 1 : -1
    } else {
      this.bearing -= dx * 0.006
      this.elevation = clamp(this.elevation + dy * 0.005, 0.008, 1.56)
    }
  }
  pan(dx: number, dy: number, screenHeight: number) {
    if (!this.free) return
    this.fit = undefined
    const { riding, camera, subject } = this
    const range = riding ? this.radius : this.distance
    const bearing = riding
      ? Math.atan2(camera.position.x - subject.x, camera.position.z - subject.z)
      : this.bearing
    const ratio = (2 * range * Math.tan((this.fov * PI) / 360)) / max(1, screenHeight)
    const c = cos(bearing),
      s = sin(bearing)
    const spot = riding ? this.shift : this.focusAt
    spot.x -= (c * dx + s * dy) * ratio
    spot.z -= (c * dy - s * dx) * ratio
    if (riding && spot.length() > LEASH) this.alight()
  }
  zoom(factor: number) {
    this.fit = undefined
    if (this.view === 'cab') {
      this.cabFov = clamp(this.cabFov * factor, 38, 83)
      return
    }
    if (this.view === 'trackside') {
      this.lookAhead = clamp(this.lookAhead + Math.log(factor) * 35, -20, 29)
      return
    }
    this.distance = clamp(
      this.distance * factor,
      this.view === 'follow' ? 8 : 3,
      this.free && !this.riding ? 2400 : 170,
    )
  }
  private ways?: Ways
  private see(field: Field, graph: RailGraph) {
    if (this.sight?.field !== field) {
      const appalachian = field.layout.land === 'appalachian'
      this.ways = new Ways(field, graph)
      const ledges = this.ledges ?? (appalachian ? new Bedrock(field, this.ways) : undefined)
      const spans = new Spans(field, graph)
      this.sight = new Sight(field, this.woods, ledges, spans, new Wires(field, graph))
      this.post = undefined
    }
    return this.sight
  }
  /**
   * Points over the line that a lens should see: metres ahead of the train the way it runs, how
   * much each matters, and metres above the rail.
   */
  private marks(
    { train }: Target,
    graph: RailGraph,
    at: [number, number][],
    up = 2.2,
    from = train.cursor,
  ) {
    const way = train.speed < 0 ? -1 : 1
    const marks: Mark[] = []
    for (const [d, weight] of at) {
      const cursor = graph.offset(from, d * way)
      if (graph.span(cursor.track).track.structure === 'tunnel') continue
      const point = asV(graph.sample(cursor).position).addScaledVector(Y, up)
      marks.push({ point, weight })
    }
    return marks
  }
  private lineside(dt: number, target: Target, graph: RailGraph, field: Field, engine: Vector3) {
    const { train } = target
    const sight = this.see(field, graph)
    sight.warm(engine)
    const away = !!this.post?.passed && this.post.last > 38
    // Something has stood in the way for a while. Cut to a post that can see.
    const blind = !!this.post && this.post.lost > 1.2 && this.post.age > 3
    if (!this.post || away || blind) {
      const forecast = (train.speed < 0 ? -1 : 1) * clamp(18 + abs(train.speed) * 2.45, 22, 52)
      // Broomsedge on a brow hides an engine as well as the brow does.
      const verge = field.layout.land === 'appalachian' ? 0.9 : 0
      const spot = v()
      let best = v(),
        least = Infinity,
        bored = false
      for (const reach of [1, 0.6, 1.4]) {
        const point = graph.offset(train.cursor, forecast * reach)
        const { position, tangent } = graph.sample(point)
        const sign = this.bearing < 0 ? -1 : 1
        const side = asV(tangent).cross(Y).normalize()
        const tunnel =
          field.layout.network.tracks.find((t) => t.id === point.track)?.structure === 'tunnel'
        if (tunnel) {
          const place = asV(position).addScaledVector(side, 2.52 * sign)
          place.y += 1.37
          if (least === Infinity) {
            best = place
            bored = true
          }
          if (reach === 1) break
          continue
        }
        const far = abs(forecast * reach)
        const marks = this.marks(target, graph, [
          // The cut opens on the engine where it is now.
          [0, 3],
          [far * 0.35, 2],
          [far * 0.7, 2],
          [far, 3],
          [far + 14, 2],
          [far + 22, 2],
          [far + 30, 1],
        ])
        // The wheels and rods too, where the engine comes by.
        marks.push(
          ...this.marks(
            target,
            graph,
            [
              [far * 0.7, 1],
              [far, 1.5],
            ],
            0.9,
          ),
        )
        for (const [turn, flip] of [sign, -sign].entries())
          for (const [n, out] of OUT.entries())
            for (const [m, raise] of RAISE.entries()) {
              const place = asV(position).addScaledVector(side, flip * out)
              const ground = field.at(place.x, place.z)
              place.y = max(place.y + 1.38, ground + 2.1 + verge) + raise
              if (ground < position.y - 5) place.y = position.y - 2.3 + raise
              // A train on another line would run through the lens, or stand before this one.
              const near = this.ways?.gap(place.x, place.y, place.z) ?? 1000
              let across = 0
              for (let d = 4.5; d < out - 1 && !across; d += 1.5) {
                const t = d / out
                spot.copy(position).lerp(place, t)
                spot.y = position.y + 2.2 + (place.y - position.y - 2.2) * t
                if ((this.ways?.gap(spot.x, spot.y, spot.z) ?? 1000) < 1.7) across = 1
              }
              const score =
                (near < 4.2 ? 20 : 0) +
                across * 1.5 +
                sight.hidden(marks, place, verge) * 12 +
                (sight.crowds(place) ? 5 : 0) +
                turn * 0.3 +
                n * 0.15 +
                m * 0.4 +
                abs(reach - 1) * 0.5
              if (score < least) {
                least = score
                best = place
                bored = false
              }
            }
        if (least < 0.05) break
      }
      this.post = { position: best, last: Infinity, passed: false, age: 0, lost: 0, bored }
    }
    const post = this.post as Trackside
    const r = engine.distanceTo(post.position)
    post.passed ||= r > post.last + 0.0001
    post.last = r
    post.age += dt
    // The hill over a tunnel hides nothing from a post inside it, and what is inside the hill is
    // not to be looked for from the open.
    const under = post.bored || graph.span(train.cursor.track).track.structure === 'tunnel'
    post.lost = !under && sight.hides(engine, post.position) ? post.lost + dt : 0
    this.wanted.copy(post.position)
    this.aim.copy(engine)
    this.fov = clamp(24 + 310 / (8 + r) + this.lookAhead, 18, 79)
  }
  /**
   * How far from the engine Follow looks. Nothing in the open. Round a tunnel that the train fills
   * it looks at the mouth where the train shows, and crosses the hill when that changes.
   */
  private lag({ train }: Target, graph: RailGraph) {
    if (this.bores?.graph !== graph) this.bores = { graph, tunnels: new Bores(graph) }
    const bored = this.bores.tunnels.near(train.cursor)
    if (!bored || !shows(train, bored)) {
      this.watch = undefined
      return
    }
    const prior = this.watch?.place
    // From as near as Close-up the way over the hill shows nothing but grass. It cuts across.
    const cuts = this.view === 'macro'
    this.watch = watch(train, bored, this.watch, cuts)
    const { place } = this.watch
    if (place === 'cab') return
    if (prior === 'cab') this.arch = -1
    else if (cuts && prior && prior !== place) {
      this.sight?.rest()
      this.transition = 0
      this.arch = -1
    } else if (prior && prior !== place) {
      this.from.copy(this.camera.position)
      this.fromAim.copy(this.subject)
      this.fromFov = this.camera.fov
      this.sight?.rest()
      this.transition = this.span = CROSSING
      this.arch = -1
    }
    return (metres: number) => lagOf({ ...bored, at: bored.at + metres }, place) + metres
  }
  /** How far a straight flight has to arch to clear the hill and its woods. */
  private rise(field: Field) {
    let most = 0
    for (let t = 0.1; t < 0.95; t += 0.05) {
      const { x, y, z } = v().lerpVectors(this.from, this.wanted, t)
      most = max(most, (field.at(x, z) + OVER - y) / sin(PI * t))
    }
    return most
  }
  update(dt: number, field: Field, graph: RailGraph, target?: Target) {
    const { camera, view } = this
    const { chasing } = this
    if (target && target.train.id !== this.driven) {
      if (chasing || view === 'cab' || view === 'trackside') this.board(field)
      this.driven = target.train.id
    }
    // Reframe an untouched table when the screen turns. Preserve an intentional
    // close framing if its owner has already panned, zoomed or rotated it.
    if (this.fit && this.fit.aspect !== camera.aspect) this.fitBoard(field, this.fit.build)
    const portrait = smooth(1.2, 0.43, camera.aspect)
    const past = target && chasing ? this.lag(target, graph) : undefined
    /** Where a chase lens looks when the engine has gone some metres farther. */
    const spot = (metres: number): Cursor | undefined =>
      target && graph.offset(target.train.cursor, past ? past(metres) : metres)
    const lag = past?.(0) ?? 0
    const held = lag ? spot(0) : undefined
    const watched = held ? graph.sample(held) : target?.pose
    const now = watched ? asV(watched.position).addScaledVector(Y, 1.85) : this.focusAt
    this.lastTarget.copy(now)
    let near = 0.24
    let focalPlane = 0
    const under =
      target &&
      chasing &&
      !past &&
      [-5, 0, 7].some((d) => {
        const cur = graph.offset(target.train.cursor, d)
        return graph.span(cur.track).track.structure === 'tunnel'
      })
    const cab = !!target && (view === 'cab' || !!under)
    if (cab !== this.inCab) {
      this.transition = 0
      this.sight?.rest()
    }
    this.inCab = cab
    if (target && cab) {
      // The two instrument decks have different sightlines. The portrait
      // lens already includes the whole speedometer. Share the correction
      // between a wider lens and a slight downward tilt to keep the road ahead.
      const diesel = target.pose.vehicle === 'diesel'
      const inset = clamp(this.cabInset - (diesel ? 0.185 : 0.137) - 0.14 * portrait, 0, 0.17)
      const lean = target.pose.vehicle === 'northern' && !under ? LEAN : undefined
      const axis = asV(target.pose.tangent)
        .normalize()
        .applyAxisAngle(Y, under ? 0 : this.head - (lean?.turn ?? 0))
      const side = axis.clone().cross(Y).normalize()
      axis.applyAxisAngle(side, (under ? -0.235 : this.pitch) - (diesel ? 0.045 : 0) - inset * 0.53)
      this.wanted.copy(target.eye)
      if (lean) {
        const outboard = asV(target.pose.tangent).cross(Y).normalize()
        this.wanted.addScaledVector(outboard, lean.side).addScaledVector(Y, lean.up)
      }
      this.aim.copy(this.wanted).addScaledVector(axis, 25)
      this.fov = (under ? 61 : this.cabFov) + portrait * 26 + inset * 72
      near = 0.042
    } else if (target && view === 'trackside') {
      this.lineside(dt, target, graph, field, now)
    } else if (target && chasing) {
      const close = view === 'macro'
      const along = asV((watched ?? target.pose).tangent)
      if (!this.initialized || this.arch < 0 || this.priorTangent.dot(along) < -0.5)
        this.priorTangent.copy(along)
      this.priorTangent.lerp(along, smoothStep(3.6, dt)).normalize()
      const dir = this.priorTangent
      const side = dir.clone().cross(Y).normalize()
      // The Appalachian sun stands low all day, so the far side of a train is in its own shadow.
      if (this.choosing && side.x * EVENING.x + side.z * EVENING.z < 0)
        this.bearing = PI - this.bearing
      this.choosing = false
      const half = STOCK[target.pose.vehicle].length / 2 - 1.5
      if (close) {
        this.focusAt.copy(now)
        this.aim.copy(now).add(this.shift)
      } else {
        const center = min(9.7, this.distance * 0.169) * (1 - 0.8 * portrait)
        this.aim
          .copy(now)
          .addScaledVector(dir, -center)
          .addScaledVector(Y, -this.distance * 0.038)
      }
      // Sweep to the valley side of the alpine circuit before the mountain wall.
      const inland = field.layout.land === 'alpine' ? smooth(62, -33, now.z) : 0
      const appalachian = field.layout.land === 'appalachian'
      const sight = this.see(field, graph)
      sight.warm(now)
      const there = (metres: number) => {
        const { position, tangent } = graph.sample(spot(metres) ?? target.train.cursor)
        const way = asV(tangent).setY(0).normalize()
        if (way.dot(dir) < 0) way.negate()
        return {
          anchor: asV(position).addScaledVector(Y, 1.85),
          tangent: way,
          side: way.clone().cross(Y),
        }
      }
      // The way through a bridge is planned by the metre, for a slow train takes a while over it.
      const approach = APPROACH.map((metres) => there(target.train.speed < 0 ? -metres : metres))
      const soon = approach.filter((_, i) => APPROACH[i] <= READY)
      const reach = sight.chase(
        {
          anchor: now,
          lead: this.aim.clone().sub(now),
          tangent: dir,
          side,
          speed: target.train.speed,
          // Two and four seconds on, the way the train runs.
          ahead: [2, 4].map((seconds) => there(target.train.speed * seconds)),
          beneath: sight.spans?.passes(soon.map(({ anchor }) => anchor)) ? approach : [],
          bearing: close
            ? this.bearing
            : this.bearing + 0.25 * portrait + inland * (PI - 1.3 - 0.5 * portrait),
          elevation: this.elevation,
          length: this.distance,
          // An upright picture is too narrow for a whole engine from its side, and so is a
          // Close-up. Every other engine shows its colours and its lamps best from ahead.
          flank: !close && target.pose.vehicle === 'northern' ? smooth(1, 1.4, camera.aspect) : 0,
          marks: [
            ...this.marks(
              target,
              graph,
              [
                [-22, 1],
                [-6, 3],
                [0, 3],
                [6, 3],
                [min(30, 8 + abs(target.train.speed) * 1.2), 2],
              ],
              undefined,
              held,
            ),
            // The engine counts from nose to tail and down to the rail. The brow of a cut that
            // leaves its roof in sight may still take the wheels and half the picture.
            ...this.marks(
              target,
              graph,
              [
                [-half, 1.5],
                [0, 1.5],
                [half, 1.5],
              ],
              RAIL,
              held,
            ),
          ],
          shaded: (x, z) => appalachian && x * EVENING.x + z * EVENING.z < 0,
        },
        this.initialized && this.arch >= 0 ? dt : 0,
        this.wanted,
      )
      // A shorter arm frames the engine, not the ground behind it.
      this.aim.lerp(now, clamp(1 - reach, 0, 1))
      this.fov = close ? 32 + portrait * 21 : 34 + portrait * 15
      this.distanceToTrain = this.wanted.distanceTo(now)
      if (close) near = clamp(this.distance * 0.0027, 0.065, 2)
      else focalPlane = this.distanceToTrain
    } else {
      const { width, depth } = field.layout
      const center = this.focusAt
      center.x = clamp(center.x, -width * 0.57, width * 0.57)
      center.z = clamp(center.z, -depth * 0.57, depth * 0.57)
      if (view === 'overview')
        center.y = mix(
          center.y,
          field.at(center.x, center.z) + 1,
          smoothStep(4, dt) * smooth(220, 55, this.distance),
        )
      this.aim.copy(center)
      this.wanted.copy(center).add(look(this.bearing, this.elevation, this.distance))
      this.wanted.y = max(this.wanted.y, field.at(this.wanted.x, this.wanted.z) + 0.92)
      this.fov = view === 'macro' ? 32 + portrait * 21 : LENS
      near = clamp(this.distance * 0.0027, 0.065, 2)
    }
    let vista = 0
    if (this.transition > 0) {
      if (this.arch < 0) this.arch = this.rise(field)
      this.transition = max(0, this.transition - dt)
      const u = 1 - smooth(0, this.span, this.transition)
      this.position.lerpVectors(this.from, this.wanted, u)
      this.subject.lerpVectors(this.fromAim, this.aim, u)
      this.position.y +=
        sin(PI * u) * max(this.arch, min(30, this.from.distanceTo(this.wanted) * 0.12))
      // Over a hill the lens looks up from the track, across the woods and out to the ridges.
      if (this.span === CROSSING) {
        vista = sin(PI * u)
        this.subject.y += vista * max(0, this.position.y - VIEW - this.subject.y)
      }
      camera.fov = mix(this.fromFov, this.fov, u)
    } else {
      this.arch = 0
      this.position.copy(this.wanted)
      this.subject.copy(this.aim)
      camera.fov = this.fov
    }
    camera.near = near
    camera.far = max(1550, this.position.distanceTo(this.subject) + 950)
    camera.position.copy(this.position)
    camera.up.copy(Y)
    camera.lookAt(this.subject)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    this.focus =
      this.focusOverride ||
      (this.transition === 0 && focalPlane > 0 ? focalPlane : mix(this.radius, AFAR, vista))
    this.blur = cab
      ? 0
      : view === 'overview'
        ? min(0.8, this.aperture)
        : view === 'macro'
          ? this.aperture * 1.35
          : this.aperture
    this.initialized = true
  }
}

type GestureHooks = {
  tap: (x: number, y: number) => void
  move: (x: number, y: number) => void
  begin?: (x: number, y: number) => boolean
  end?: () => void
  panMode: () => boolean
}
/** Pointer events give touch, pen and mouse the same tap threshold and two-finger navigation. */
export function gestures(canvas: HTMLCanvasElement, rig: Cameras, hooks: GestureHooks) {
  type Spot = { x: number; y: number }
  const held = new Map<number, Spot>()
  let start: Spot | undefined
  let painting = false
  let dragging = false
  let pan = false
  const pos = (e: PointerEvent) => ({ x: e.clientX, y: e.clientY })
  canvas.addEventListener('contextmenu', (e) => e.preventDefault())
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      if (e.shiftKey && rig.free) rig.pan(-e.deltaX, -e.deltaY, canvas.clientHeight)
      else rig.zoom(Math.exp(clamp(e.deltaY * (e.ctrlKey ? 0.012 : 0.00185), -0.63, 0.63)))
    },
    { passive: false },
  )
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId)
    held.set(e.pointerId, pos(e))
    start = pos(e)
    pan = e.shiftKey || e.button !== 0 || hooks.panMode()
    if (held.size > 1) {
      dragging = true
      if (painting) hooks.end?.()
      painting = false
      return
    }
    painting = hooks.begin?.(e.clientX, e.clientY) ?? false
    dragging = painting
  })
  canvas.addEventListener('pointermove', (e) => {
    const prev = held.get(e.pointerId)
    if (!prev) {
      hooks.move(e.clientX, e.clientY)
      return
    }
    const { x, y } = pos(e)
    const dx = x - prev.x,
      dy = y - prev.y
    held.set(e.pointerId, { x, y })
    if (start && hypot(x - start.x, y - start.y) > 5) dragging = true
    if (!dragging) return
    if (held.size > 1) {
      const other = [...held].find(([id]) => id !== e.pointerId)?.[1]
      if (!other) return
      const before = hypot(prev.x - other.x, prev.y - other.y),
        after = hypot(x - other.x, y - other.y)
      if (before > 15 && after > 15) rig.zoom(before / after)
      rig.pan(dx / 2, dy / 2, canvas.clientHeight)
    } else if (painting) hooks.move(x, y)
    else if (pan && rig.free) rig.pan(dx, dy, canvas.clientHeight)
    else rig.turn(dx, dy)
  })
  const release = (e: PointerEvent) => {
    if (!held.delete(e.pointerId)) return
    if (painting) hooks.end?.()
    if (!dragging && e.type === 'pointerup' && e.button === 0) hooks.tap(e.clientX, e.clientY)
    if (!held.size) {
      dragging = false
      painting = false
      start = undefined
    }
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('lostpointercapture', release)
}
