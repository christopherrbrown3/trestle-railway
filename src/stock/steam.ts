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

/** One side of the motion: rods, crosshead and valve gear, solved in the body's x–y plane. */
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
  private readonly die: Flat
  private readonly radiusRod: Link
  private readonly lever: Link
  private readonly union: Flat
  private readonly linkSide: number
  private readonly leverSide: number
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
    this.die = flat(need(this.link.node, `ExpansionLink${side}Die`))
    this.radiusRod = new Link(root, `RadiusRod${side}`)
    this.lever = new Link(root, `CombinationLever${side}`)
    // The union link rides the crosshead, so the lever's foot keeps its place on it.
    const foot = add(flat(this.lever.node), flat(need(this.lever.node, `CombinationLever${side}End`)))
    this.union = sub(foot, flat(this.crosshead))
    const pivot = flat(this.link.node)
    const tail = add(pivot, flat(need(this.link.node, `ExpansionLink${side}End`)))
    this.linkSide = sideOf(pivot, add(this.axle, this.eccentricPin), tail)
    this.leverSide = sideOf(add(pivot, this.die), foot, flat(this.lever.node))
  }

  /** Pose for the main driver's present turn, on a layout's `warp`. */
  pose(warp: Warp) {
    const angle = this.main.rotation.z
    const pin = add(this.axle, turn(this.crankPin, angle))
    this.crank.position.z = warpZ(this.crankZ, warp)
    this.eccentric.position.z = warpZ(this.eccentricZ, warp)
    // The side rod couples every driver at the same phase, so it only translates.
    const rod = add(pin, this.sideRodAt)
    this.sideRod.position.set(rod.x, rod.y, warpZ(this.sideRodZ, warp))
    // The crosshead slides on its guides; the main rod keeps its length between them.
    const drop = this.guide - pin.y
    const reach = Math.sqrt(Math.max(0, this.mainRod.length ** 2 - drop * drop))
    const wrist = { x: pin.x + this.forward * reach, y: this.guide }
    this.mainRod.set(pin, wrist, warp)
    this.crosshead.position.set(wrist.x, wrist.y, warpZ(this.crossheadZ, warp))
    // The return crank swings the expansion link about its fixed trunnion.
    const eccentric = add(this.axle, turn(this.eccentricPin, angle))
    const pivot = flat(this.link.node)
    const tail = joint(pivot, eccentric, this.link.length, this.eccentricRod.length, this.linkSide)
    this.link.set(pivot, tail, warp)
    this.eccentricRod.set(eccentric, tail, warp)
    // The radius rod runs from the die block to the combination lever, whose foot the
    // crosshead carries through the union link.
    const die = add(pivot, turn(this.die, this.link.node.rotation.z))
    const foot = add(wrist, this.union)
    const top = joint(die, foot, this.radiusRod.length, this.lever.length, this.leverSide)
    this.radiusRod.set(die, top, warp)
    this.lever.set(top, foot, warp)
  }
}

/**
 * The rods and valve gear of the steam rig (plan 2.4). The drivers turn by travel in the
 * vehicle model; this places every rod, crosshead and link from the main driver's angle,
 * and moves them out or in with the layout's gauge. It drives pivots only, so it poses
 * whichever detail level hangs meshes under them, including a far level that keeps the
 * valve-gear pivots without meshes.
 */
export class SteamGear {
  private readonly sides: Motion[]
  /** Fixed outboard markers on the cylinders, such as the cylinder cocks. */
  private readonly fixed: { node: Object3D; z: number }[]

  static fits(root: Object3D) {
    return !!root.getObjectByName('CrankR') && !!root.getObjectByName('CrankL')
  }

  constructor(root: Object3D) {
    this.sides = [new Motion(root, 'R'), new Motion(root, 'L')]
    this.fixed = ['CockR', 'CockL'].flatMap((name) => {
      const node = root.getObjectByName(name)
      return node ? [{ node, z: node.position.z }] : []
    })
  }

  /** Follow the main driver, which the vehicle model turns by travel. */
  pose(warp: Warp) {
    for (const side of this.sides) side.pose(warp)
    for (const { node, z } of this.fixed) node.position.z = warpZ(z, warp)
  }
}
