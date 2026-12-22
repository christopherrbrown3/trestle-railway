import type { Object3D } from 'three'

/**
 * How a car's running gear follows the rails of the layout it is on (plan 2.5). A model
 * built for a half gauge `half` runs on rails `scale` times as far apart. Inside the
 * built gauge every z stretches by `scale`, and beyond it everything moves out by
 * `shift`, so treads land on the rails and side frames, cylinders and rods move rigidly.
 */
export type Warp = { scale: number; shift: number; half: number }

/** The lateral warp of the `Chassis` shader, for code that places parts on the CPU. */
export function warpZ(z: number, { scale, shift, half }: Warp) {
  return Math.abs(z) <= half ? z * scale : z + Math.sign(z) * shift
}

type Flat = { x: number; y: number }

const turn = ({ x, y }: Flat, angle: number): Flat => {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  return { x: x * c - y * s, y: x * s + y * c }
}
const add = (a: Flat, b: Flat): Flat => ({ x: a.x + b.x, y: a.y + b.y })
const sub = (a: Flat, b: Flat): Flat => ({ x: a.x - b.x, y: a.y - b.y })
const heading = ({ x, y }: Flat) => Math.atan2(y, x)
const flat = (node: Object3D): Flat => ({ x: node.position.x, y: node.position.y })

/**
 * The point `ra` from `a` and `rb` from `b`, on the side of the line a → b that `side`
 * names: the pin where two links meet. Links pulled past their reach meet on the line.
 */
export function joint(a: Flat, b: Flat, ra: number, rb: number, side: number): Flat {
  const d = sub(b, a)
  const span = Math.hypot(d.x, d.y) || 1e-9
  const along = (span * span + ra * ra - rb * rb) / (2 * span)
  const rise = Math.sqrt(Math.max(0, ra * ra - along * along)) * side
  return {
    x: a.x + (d.x * along - d.y * rise) / span,
    y: a.y + (d.y * along + d.x * rise) / span,
  }
}

/** Which side of a → b the point p lies on, as built. */
const sideOf = (a: Flat, b: Flat, p: Flat) => {
  const d = sub(b, a)
  const e = sub(p, a)
  return d.x * e.y - d.y * e.x >= 0 ? 1 : -1
}

function need(root: Object3D, name: string) {
  const node = root.getObjectByName(name)
  if (!node) throw new Error(`Missing stock pivot ${name}`)
  return node
}

/** A link of the motion: a pivot node and the rest heading and length of its `End`. */
class Link {
  readonly node: Object3D
  readonly length: number
  readonly rest: number
  readonly z: number
  constructor(root: Object3D, name: string) {
    this.node = need(root, name)
    const end = flat(need(this.node, `${name}End`))
    this.length = Math.hypot(end.x, end.y)
    this.rest = heading(end)
    this.z = this.node.position.z
  }
  /** Put the driving joint at `from` and turn the link until its end lies toward `to`. */
  set(from: Flat, to: Flat, warp: Warp) {
    this.node.position.set(from.x, from.y, warpZ(this.z, warp))
    this.node.rotation.z = heading(sub(to, from)) - this.rest
  }
}

/** How far the reverser throws the yoke from mid gear at full gear: 24 degrees. */
export const FULL_GEAR = 0.42
/** A power reverse takes this long from one end of its travel to the other. */
export const REVERSE_SECONDS = 1.6

/** The x where a link of length `reach` from `from` meets the level y, ahead or behind. */
const level = (from: Flat, reach: number, y: number, ahead: number): Flat => ({
  x: from.x + ahead * Math.sqrt(Math.max(0, reach * reach - (y - from.y) ** 2)),
  y,
})

/**
 * The root of `miss` near `start`, by Newton's method. The linkages converge in three or
 * four steps. The step is held to a tenth of a radian, so a rig that cannot close, such as
 * the stand-in's, still comes to rest at a finite angle.
 */
function settle(miss: (angle: number) => number, start: number) {
  let angle = start
  for (let i = 0; i < 12; i++) {
    const gap = miss(angle)
    if (Math.abs(gap) < 1e-9) break
    const slope = (miss(angle + 1e-5) - miss(angle - 1e-5)) / 2e-5
    if (Math.abs(slope) < 1e-6) break
    angle -= Math.max(-0.1, Math.min(0.1, gap / slope))
  }
  return angle
}

/** Where the yoke holds the swing links' hanger pin, the same on both sides. */
class Yoke {
  private readonly node: Object3D
  private readonly at: Flat
  private readonly pin: Flat
  private readonly reachPin: Flat
  private readonly reachRod: Link
  /** The height the reach rod's rear joint keeps, behind the cab skirt. */
  private readonly rear: number
  private readonly aft: number
  hanger: Flat

  constructor(root: Object3D) {
    this.node = need(root, 'ReverseYoke')
    this.at = flat(this.node)
    this.pin = flat(need(this.node, 'ReverseYokeHanger'))
    this.reachPin = flat(need(this.node, 'ReverseYokeEnd'))
    this.reachRod = new Link(root, 'ReachRod')
    const end = flat(need(this.reachRod.node, 'ReachRodEnd'))
    this.rear = this.reachRod.node.position.y + end.y
    this.aft = Math.sign(end.x) || -1
    this.hanger = add(this.at, this.pin)
  }

  /** Throw the yoke by the gear: 1 is full forward, 0 mid gear and −1 full back gear. */
  pose(gear: number, warp: Warp) {
    // Forward is toward the cylinders, which is a negative turn about z.
    const angle = -gear * FULL_GEAR
    this.node.rotation.z = angle
    this.hanger = add(this.at, turn(this.pin, angle))
    const top = add(this.at, turn(this.reachPin, angle))
    this.reachRod.set(top, level(top, this.reachRod.length, this.rear, this.aft), warp)
  }
}

/**
 * One side of the motion: rods, crosshead and Baker valve gear, solved in the body's x–y
 * plane. The return crank rocks the connecting link (`ExpansionLink`) through the eccentric
 * rod. Swing links hang its middle pin (`Die`) from the yoke, and its top turns the bell
 * crank, whose long arm works the radius rod. In mid gear the hanger pin lines up with the
 * bell crank's joint and the crank stands still.
 */
class Motion {
  private readonly crank: Object3D
  private readonly eccentric: Object3D
  private readonly crankPin: Flat
  private readonly eccentricPin: Flat
  private readonly crankZ: number
  private readonly eccentricZ: number
  private readonly sideRod: Object3D
  private readonly sideRodZ: number
  private readonly sideRodAt: Flat
  private readonly mainRod: Link
  private readonly crosshead: Object3D
  private readonly crossheadZ: number
  private readonly guide: number
  private readonly forward: number
  private readonly eccentricRod: Link
  private readonly link: Link
  private readonly swing: Link
  /** Along the connecting link: its bell crank joint to the swing links' pin. */
  private readonly upper: number
  private readonly bell: Object3D
  private readonly bellZ: number
  private readonly bellAt: Flat
  private readonly bellIn: Flat
  private readonly bellOut: Flat
  private readonly bellSide: number
  private readonly radiusRod: Link
  private readonly lever: Link
  private readonly leverPin: Flat
  private readonly leverEnd: Flat
  private readonly stem: Object3D
  private readonly stemZ: number
  private readonly stemY: number
  private readonly union: Link
  private readonly unionAt: Flat
  private readonly unionAhead: number
  private readonly axle: Flat
  private readonly main: Object3D

  constructor(root: Object3D, side: 'R' | 'L') {
    this.crank = need(root, `Crank${side}`)
    this.eccentric = need(root, `Eccentric${side}`)
    const main = this.crank.parent
    if (!main || this.eccentric.parent !== main)
      throw new Error(`Crank${side} and Eccentric${side} must ride the main driver`)
    this.main = main
    this.axle = flat(main)
    this.crankPin = flat(this.crank)
    this.eccentricPin = flat(this.eccentric)
    this.crankZ = this.crank.position.z
    this.eccentricZ = this.eccentric.position.z
    const pin = add(this.axle, this.crankPin)
    this.sideRod = need(root, `SideRod${side}`)
    this.sideRodZ = this.sideRod.position.z
    this.sideRodAt = sub(flat(this.sideRod), pin)
    this.mainRod = new Link(root, `MainRod${side}`)
    this.crosshead = need(root, `Crosshead${side}`)
    this.crossheadZ = this.crosshead.position.z
    this.guide = this.crosshead.position.y
    this.forward = Math.sign(this.crosshead.position.x - pin.x) || 1
    this.eccentricRod = new Link(root, `EccentricRod${side}`)
    this.link = new Link(root, `ExpansionLink${side}`)
    this.swing = new Link(root, `SwingLink${side}`)
    const middle = flat(need(this.link.node, `ExpansionLink${side}Die`))
    this.upper = Math.hypot(middle.x, middle.y)
    this.bell = need(root, `BellCrank${side}`)
    this.bellZ = this.bell.position.z
    this.bellAt = flat(this.bell)
    this.bellIn = flat(need(this.bell, `BellCrank${side}In`))
    this.bellOut = flat(need(this.bell, `BellCrank${side}End`))
    const joined = flat(this.link.node)
    this.bellSide = sideOf(this.bellAt, add(joined, middle), joined)
    this.radiusRod = new Link(root, `RadiusRod${side}`)
    this.lever = new Link(root, `CombinationLever${side}`)
    this.leverPin = flat(need(this.lever.node, `CombinationLever${side}Pin`))
    this.leverEnd = flat(need(this.lever.node, `CombinationLever${side}End`))
    this.stem = need(root, `ValveStem${side}`)
    this.stemZ = this.stem.position.z
    this.stemY = this.stem.position.y
    this.union = new Link(root, `UnionLink${side}`)
    this.unionAt = sub(flat(this.union.node), flat(this.crosshead))
    this.unionAhead = Math.sign(flat(need(this.union.node, `UnionLink${side}End`)).x) || 1
  }

  /** Pose for the main driver's present turn and the yoke, on a layout's `warp`. */
  pose(yoke: Yoke, warp: Warp) {
    const angle = this.main.rotation.z
    const pin = add(this.axle, turn(this.crankPin, angle))
    this.crank.position.z = warpZ(this.crankZ, warp)
    this.eccentric.position.z = warpZ(this.eccentricZ, warp)
    // The side rod couples every driver at the same phase, so it only translates.
    const rod = add(pin, this.sideRodAt)
    this.sideRod.position.set(rod.x, rod.y, warpZ(this.sideRodZ, warp))
    // The crosshead slides on its guides; the main rod keeps its length between them.
    const wrist = level(pin, this.mainRod.length, this.guide, this.forward)
    this.mainRod.set(pin, wrist, warp)
    this.crosshead.position.set(wrist.x, wrist.y, warpZ(this.crossheadZ, warp))
    this.valve(this.gear(yoke.hanger, angle, warp), wrist, warp)
  }

  /** The Baker gear, from the return crank to the bell crank's lower pin. */
  private gear(hanger: Flat, angle: number, warp: Warp): Flat {
    const eccentric = add(this.axle, turn(this.eccentricPin, angle))
    const arm = Math.hypot(this.bellIn.x, this.bellIn.y)
    // One unknown: the swing links' lean from plumb. It fixes the middle pin, then the bell
    // crank's joint and the connecting link's foot, which the eccentric rod must reach.
    const close = (lean: number) => {
      const middle = add(hanger, turn({ x: 0, y: -this.swing.length }, lean))
      const top = joint(this.bellAt, middle, arm, this.upper, this.bellSide)
      const k = this.link.length / this.upper
      const foot = { x: top.x + (middle.x - top.x) * k, y: top.y + (middle.y - top.y) * k }
      return { middle, top, foot }
    }
    const reach = this.eccentricRod.length
    const upright = Math.asin(
      Math.max(-1, Math.min(1, (flat(this.link.node).x - hanger.x) / this.swing.length)),
    )
    const lean = settle((at) => {
      const { foot } = close(at)
      return Math.hypot(foot.x - eccentric.x, foot.y - eccentric.y) - reach
    }, upright)
    const { middle, top, foot } = close(lean)
    this.eccentricRod.set(eccentric, foot, warp)
    this.swing.set(hanger, middle, warp)
    this.link.set(top, foot, warp)
    const swung = heading(sub(top, this.bellAt)) - heading(this.bellIn)
    this.bell.position.z = warpZ(this.bellZ, warp)
    this.bell.rotation.z = Math.atan2(Math.sin(swung), Math.cos(swung))
    return add(this.bellAt, turn(this.bellOut, this.bell.rotation.z))
  }

  /**
   * The combination lever joins three motions: the radius rod at its top, the valve stem
   * sliding on its guide, and the crosshead through the union link at its foot.
   */
  private valve(from: Flat, wrist: Flat, warp: Warp) {
    const hub = add(wrist, this.unionAt)
    const close = (lean: number) => {
      const pin = turn(this.leverPin, lean)
      const end = turn(this.leverEnd, lean)
      const y = this.stemY - pin.y
      const foot = level(hub, this.union.length, y + end.y, this.unionAhead)
      return { top: { x: foot.x - end.x, y }, pin, foot }
    }
    const lean = settle((at) => {
      const { top } = close(at)
      return Math.hypot(top.x - from.x, top.y - from.y) - this.radiusRod.length
    }, this.lever.node.rotation.z)
    const { top, pin, foot } = close(lean)
    this.radiusRod.set(from, top, warp)
    this.lever.set(top, foot, warp)
    this.stem.position.set(top.x + pin.x, this.stemY, warpZ(this.stemZ, warp))
    this.union.set(hub, foot, warp)
  }
}

/**
 * The rods and valve gear of the steam rig (plan 2.4). The drivers turn by travel in the
 * vehicle model; this places every rod, crosshead and link from the main driver's angle and
 * the reverser, and moves them out or in with the layout's gauge. It drives pivots only, so
 * it poses whichever detail level hangs meshes under them, including a far level that keeps
 * the valve-gear pivots without meshes.
 */
export class SteamGear {
  private readonly yoke: Yoke
  private readonly sides: Motion[]
  /** Fixed outboard markers on the cylinders, such as the cylinder cocks. */
  private readonly fixed: { node: Object3D; z: number }[]
  /** The yoke's place: 1 full forward, 0 mid gear as built, −1 full back gear. */
  private setting = 0
  private reversed = false

  static fits(root: Object3D) {
    return !!root.getObjectByName('CrankR') && !!root.getObjectByName('CrankL')
  }

  constructor(root: Object3D) {
    this.yoke = new Yoke(root)
    this.sides = [new Motion(root, 'R'), new Motion(root, 'L')]
    this.fixed = ['CockR', 'CockL'].flatMap((name) => {
      const node = root.getObjectByName(name)
      return node ? [{ node, z: node.position.z }] : []
    })
  }

  /** The yoke's place between full back gear (−1) and full forward gear (1). */
  get gear() {
    return this.setting
  }

  /**
   * Follow the reverser. The power reverse carries the yoke across at a steady rate; an
   * engine that has just been placed takes its gear at once. Returns whether the yoke moved,
   * so the caller poses the gear again.
   */
  reverse(direction: 1 | -1, dt: number) {
    const step = this.reversed ? (2 * Math.max(0, dt)) / REVERSE_SECONDS : 2
    const next = Math.max(this.setting - step, Math.min(this.setting + step, direction))
    const moved = next !== this.setting
    this.setting = next
    this.reversed = true
    return moved
  }

  /** Follow the main driver, which the vehicle model turns by travel. */
  pose(warp: Warp) {
    this.yoke.pose(this.setting, warp)
    for (const side of this.sides) side.pose(this.yoke, warp)
    for (const { node, z } of this.fixed) node.position.z = warpZ(z, warp)
  }
}
