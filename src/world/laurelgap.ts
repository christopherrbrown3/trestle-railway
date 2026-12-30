import { RailGraph } from '../rail/graph.ts'
import {
  type BridgeStyle,
  type Cursor,
  GAUGES,
  type Network,
  type Point,
  type RailNode,
  type Structure,
  type Track,
  type Train,
} from '../rail/types.ts'
import { type Folk, seedFor } from '../village/appalachian/folk.ts'
import { fbm, noise, random, smooth } from './math.ts'
import type { Kind, Layout, Placement } from './types.ts'

// Laurel Gap, the Appalachian layout (plan section 3.5, docs/laurelgap.md). A passenger loop runs
// high round the board and crosses the river gorge on a steel trestle viaduct. A coal loop runs
// inside it, low beside the river, and the two share a double track past the depot. A branch
// climbs a hollow from the coal loop to the tipple. Prototype metres, +Y up, the water table at 0.

/** A point on a horizontal alignment. Heading is measured from +X toward +Z. */
type Station = { x: number; z: number; heading: number }
type Piece = {
  length: number
  /** Turning radius, or 0 on a straight. */
  radius: number
  /** Signed turn in radians. Positive turns from +X toward +Z. */
  sweep: number
  at(u: number): Station
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))

function straight(from: Station, length: number): Piece {
  const c = Math.cos(from.heading),
    s = Math.sin(from.heading)
  return {
    length,
    radius: 0,
    sweep: 0,
    at: (u) => ({ x: from.x + c * u, z: from.z + s * u, heading: from.heading }),
  }
}
function curve(from: Station, radius: number, sweep: number): Piece {
  const side = Math.sign(sweep)
  const cx = from.x - Math.sin(from.heading) * radius * side,
    cz = from.z + Math.cos(from.heading) * radius * side
  const start = Math.atan2(from.z - cz, from.x - cx)
  return {
    length: radius * Math.abs(sweep),
    radius,
    sweep,
    at: (u) => {
      const a = start + (side * u) / radius
      return {
        x: cx + radius * Math.cos(a),
        z: cz + radius * Math.sin(a),
        heading: from.heading + (side * u) / radius,
      }
    },
  }
}

/** Straights and circular curves laid end to end, measured by distance from the start. */
class Alignment {
  readonly pieces: Piece[]
  readonly starts: number[] = []
  readonly length: number
  readonly closed: boolean
  constructor(pieces: Piece[], closed: boolean) {
    this.pieces = pieces.filter((p) => p.length > 1e-9)
    this.closed = closed
    let s = 0
    for (const p of this.pieces) {
      this.starts.push(s)
      s += p.length
    }
    this.length = s
  }
  /** A closed loop surveyed from a tangent polygon of [x, z, radius] corners. */
  static loop(corners: readonly (readonly [number, number, number])[]) {
    const n = corners.length
    const turns = corners.map(([x, z, radius], i) => {
      const [px, pz] = corners[(i + n - 1) % n],
        [nx, nz] = corners[(i + 1) % n]
      const into = Math.atan2(z - pz, x - px),
        out = Math.atan2(nz - z, nx - x)
      const sweep = wrap(out - into)
      const reach = radius * Math.tan(Math.abs(sweep) / 2)
      return {
        radius,
        sweep,
        enter: { x: x - Math.cos(into) * reach, z: z - Math.sin(into) * reach, heading: into },
        leave: { x: x + Math.cos(out) * reach, z: z + Math.sin(out) * reach, heading: out },
      }
    })
    const pieces: Piece[] = []
    for (let i = 0; i < n; i++) {
      const from = turns[i].leave,
        next = turns[(i + 1) % n]
      const dx = next.enter.x - from.x,
        dz = next.enter.z - from.z
      const length = Math.hypot(dx, dz)
      if (length > 1e-6 && Math.abs(wrap(Math.atan2(dz, dx) - from.heading)) > 1e-6)
        throw new RangeError(`Laurel Gap corners ${i} and ${(i + 1) % n} overlap`)
      pieces.push(straight(from, length), curve(next.enter, next.radius, next.sweep))
    }
    return new Alignment(pieces, true)
  }
  /** An open path of straights [length] and curves [radius, degrees] from a start station. */
  static path(start: Station, steps: readonly (number | readonly [number, number])[]) {
    const pieces: Piece[] = []
    let at = start
    for (const step of steps) {
      const piece =
        typeof step === 'number' ? straight(at, step) : curve(at, step[0], (step[1] * Math.PI) / 180)
      pieces.push(piece)
      at = piece.at(piece.length)
    }
    return new Alignment(pieces, false)
  }
  index(s: number) {
    let i = this.pieces.length - 1
    while (i > 0 && this.starts[i] > s + 1e-9) i--
    return i
  }
  /** Distance along the path to the point nearest (x, z), snapped to a change of curvature. */
  find(x: number, z: number) {
    const gap = (s: number) => {
      const p = this.at(s)
      return Math.hypot(p.x - x, p.z - z)
    }
    let best = 0
    for (let s = 0; s <= this.length; s += 0.5) if (gap(s) < gap(best)) best = s
    for (let step = 0.25; step > 1e-9; step /= 2) {
      if (gap(best - step) < gap(best)) best -= step
      else if (gap(best + step) < gap(best)) best += step
    }
    const edge = this.starts.find((start) => Math.abs(start - best) < 0.5)
    return edge ?? best
  }
  at(s: number): Station {
    const t = this.closed ? ((s % this.length) + this.length) % this.length : s
    const i = this.index(t)
    return this.pieces[i].at(Math.min(this.pieces[i].length, t - this.starts[i]))
  }
}

/** Straight grades between [distance, height] points, eased by parabolic vertical curves. */
class Profile {
  private readonly points: readonly (readonly [number, number])[]
  private readonly ease: number
  constructor(points: readonly (readonly [number, number])[], ease = 60) {
    this.points = points
    this.ease = ease
  }
  private slope(i: number) {
    const [s0, y0] = this.points[i],
      [s1, y1] = this.points[i + 1]
    return (y1 - y0) / (s1 - s0)
  }
  height(s: number) {
    const p = this.points
    const h = this.ease / 2
    let y = p[0][1] + this.slope(0) * (s - p[0][0])
    for (let i = 1; i < p.length - 1; i++) {
      const u = s - p[i][0]
      const k = this.slope(i) - this.slope(i - 1)
      y += k * (u < -h ? 0 : u > h ? u : (u + h) ** 2 / (2 * this.ease))
    }
    return y
  }
  /** Where the vertical curves begin and end, so that each track is a plain grade or one curve. */
  breaks(length: number) {
    const h = this.ease / 2
    const marks: number[] = []
    for (const [s] of this.points.slice(1, -1))
      for (const mark of [s - h, s + h]) {
        const m = ((mark % length) + length) % length
        const gap = (o: number) => Math.min(Math.abs(o - m), length - Math.abs(o - m))
        if (marks.every((o) => gap(o) > 1e-6)) marks.push(m % length)
      }
    return marks
  }
  grade(s: number) {
    const p = this.points
    const h = this.ease / 2
    let g = this.slope(0)
    for (let i = 1; i < p.length - 1; i++) {
      const u = s - p[i][0]
      g += (this.slope(i) - this.slope(i - 1)) * (u < -h ? 0 : u > h ? 1 : (u + h) / this.ease)
    }
    return g
  }
}

/** One named run of track, from a distance along its alignment to the next section. */
type Section = { from: number; id: string; structure?: Structure; style?: BridgeStyle }

/** Lays cubic tracks along an alignment with continuous bearings and grades at every joint. */
class Surveyor {
  readonly nodes: RailNode[] = []
  readonly tracks: Track[] = []
  private readonly byId = new Map<string, RailNode>()
  node(id: string) {
    const node = this.byId.get(id)
    if (!node) throw new RangeError(`No node ${id}`)
    return node
  }
  /**
   * Plain sections split at every change of curvature and every `most` metres. A bridge or a
   * tunnel is always one straight or one curve. `join` reuses existing nodes at either end.
   */
  lay(
    path: Alignment,
    profile: Profile,
    sections: readonly Section[],
    end = path.length,
    join: { start?: string; end?: string } = {},
    most = 72,
  ) {
    const cuts: { s: number; id: string; section: Section }[] = []
    sections.forEach((section, i) => {
      const to = i + 1 < sections.length ? sections[i + 1].from : end
      const solid = section.structure !== undefined && section.structure !== 'ground'
      const within = (s: number) => s > section.from + 1e-6 && s < to - 1e-6
      if (solid && path.starts.some(within)) throw new RangeError(`${section.id} changes curvature`)
      const inner = solid
        ? []
        : [...new Set([...path.starts, ...profile.breaks(path.length)])]
            .filter((s) => within(s))
            .sort((x, y) => x - y)
            // Keep no stub of track shorter than 6 m beside a change of curvature.
            .filter(
              (s, _, all) =>
                path.starts.includes(s) || all.every((o) => o === s || Math.abs(o - s) > 6),
            )
            .filter((s) => path.starts.includes(s) || (s > section.from + 6 && s < to - 6))
      const marks = [section.from, ...inner, to]
      const parts: number[] = []
      for (let j = 0; j < marks.length - 1; j++) {
        const piece = path.pieces[path.index((marks[j] + marks[j + 1]) / 2)]
        const longest = piece.radius ? Math.min(most, (piece.radius * Math.PI) / 4) : most
        const n = solid ? 1 : Math.ceil((marks[j + 1] - marks[j]) / longest - 1e-9)
        for (let k = 0; k < n; k++) parts.push(marks[j] + ((marks[j + 1] - marks[j]) * k) / n)
      }
      parts.forEach((s, k) => {
        cuts.push({ s, id: k ? `${section.id}-${k + 1}` : section.id, section })
      })
    })
    const closed = path.closed && Math.abs(end - path.length) < 1e-6 && cuts[0].s === 0
    const ids = cuts.map((c, i) => (i === 0 && join.start ? join.start : c.id))
    ids.push(closed ? ids[0] : (join.end ?? `${cuts[cuts.length - 1].section.id}-end`))
    const place = (s: number, id: string) => {
      const existing = this.byId.get(id)
      if (existing) return existing
      const p = path.at(s)
      const node = { id, x: round(p.x), y: round(profile.height(s)), z: round(p.z) }
      this.byId.set(id, node)
      this.nodes.push(node)
      return node
    }
    for (let i = 0; i < cuts.length; i++) {
      const a = cuts[i].s,
        b = i + 1 < cuts.length ? cuts[i + 1].s : end
      const from = place(a, ids[i]),
        to = place(b, ids[i + 1])
      const piece = path.pieces[path.index((a + b) / 2)]
      const turn = piece.radius ? (piece.sweep * (b - a)) / piece.length : 0
      const reach = piece.radius ? (4 / 3) * Math.tan(Math.abs(turn) / 4) * piece.radius : (b - a) / 3
      const { section } = cuts[i]
      const track: Track = {
        id: cuts[i].id,
        a: from.id,
        b: to.id,
        c1: handle(from, path.at(a).heading, profile.grade(a), reach),
        c2: handle(to, path.at(b).heading, profile.grade(b), -reach),
        structure: section.structure ?? 'ground',
      }
      if (section.style) track.style = section.style
      this.tracks.push(track)
    }
    return ids
  }
}
function handle(p: Point, heading: number, grade: number, reach: number): Point {
  return {
    x: round(p.x + Math.cos(heading) * reach),
    y: round(p.y + grade * reach),
    z: round(p.z + Math.sin(heading) * reach),
  }
}
const round = (n: number) => Math.round(n * 1e6) / 1e6

// The heights the plan fixes. The viaduct deck stands about 30 m over the river, the double
// track past the depot is level between the two loops, and the coal loop dips to the narrows.
const VIADUCT = 29
const DEPOT = 19.7
const NARROWS = 11.3
const EASE = 60

/**
 * The passenger loop: a tangent polygon run clockwise, starting where the viaduct begins at its
 * eastern end. The west half keeps the gorge rim, the tunnel and the depot straight; the east half
 * swings round the eastern ridge in curves of 100–350 m.
 */
const EAST_END = 72.1
const SOUTH_EAST = [270, 145, 100] as const
/** The bend east of the viaduct ends exactly where the viaduct begins. */
const BEND = (() => {
  const radius = 350
  let x = EAST_END + 20
  for (let k = 0; k < 8; k++) {
    const turn = Math.atan2(110 - SOUTH_EAST[1], x - SOUTH_EAST[0]) - Math.PI
    x = EAST_END + radius * Math.tan(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))) / 2)
  }
  return [x, 110, radius] as const
})()
const PASSENGER = Alignment.loop([
  BEND,
  [-255, 110, 75],
  [-255, -150, 80],
  [232, -150, 100],
  [290, -30, 135],
  SOUTH_EAST,
])
/** The coal loop inside it, clockwise from the end of its bend above the hollow. */
const COAL = Alignment.loop([
  [100, 72, 300],
  [-185, 72, 60],
  [-215, -125, 100],
  [-50.71, -125, 70],
  [-13.71, -145, 70],
  [128.75, -145, 70],
  [162.75, -130, 70],
  [252, -130, 65],
  [258, -30, 130],
  [220, 92, 95],
])
/** Where the coal loop's branch leaves it, facing east up the hollow. */
const BRANCH_AT = COAL.find(37, 72)
const BRANCH: readonly (number | readonly [number, number])[] = [[50, -70], 70, [50, 45], 55]
/** The double track past the depot, level on both loops between these two x positions. */
const DOUBLE = [4, 114] as const
/** The branch alignment, leaving the coal loop facing back along it. */
const SPUR = (() => {
  const start = COAL.at(BRANCH_AT)
  return Alignment.path({ ...start, heading: start.heading + Math.PI }, BRANCH)
})()
/** Where each loop's level stretches lie, as [from, to] distances along it: the viaduct over the
 * gorge, the coal loop's girder over the narrows and the double track past the depot. */
const SPANS = {
  viaduct: [0, 220],
  passengerDepot: [PASSENGER.find(DOUBLE[0], -150), PASSENGER.find(DOUBLE[1], -150)],
  narrows: [COAL.find(1.4, 72), COAL.find(-22.6, 72)],
  coalDepot: [COAL.find(DOUBLE[0], -145), COAL.find(DOUBLE[1], -145)],
}

/** Level over two stretches, in order along the loop, with even grades between them both ways. */
function loopProfile(
  length: number,
  [a0, a1]: readonly number[],
  first: number,
  [b0, b1]: readonly number[],
  second: number,
) {
  const h = EASE / 2
  return new Profile(
    // One lap either side as well, so a level span that starts at the loop's origin still eases in.
    [
      [b0 - h - length, second],
      [b1 + h - length, second],
      [a0 - h, first],
      [a1 + h, first],
      [b0 - h, second],
      [b1 + h, second],
      [a0 - h + length, first],
      [a1 + h + length, first],
    ],
    EASE,
  )
}

const RISE = loopProfile(PASSENGER.length, SPANS.viaduct, VIADUCT, SPANS.passengerDepot, DEPOT)
// The coal loop climbs both ways from the narrows to the depot, a reverse of the passenger's.
const DIP = loopProfile(COAL.length, SPANS.narrows, NARROWS, SPANS.coalDepot, DEPOT)

function railway(): Network {
  const survey = new Surveyor()
  const at = (path: Alignment, x: number, z: number) => path.find(x, z)
  const passenger = RISE
  survey.lay(PASSENGER, passenger, [
    { from: SPANS.viaduct[0], id: 'viaduct', structure: 'bridge', style: 'steel' },
    { from: SPANS.viaduct[1], id: 'gap-west' },
    { from: at(PASSENGER, -180, 110), id: 'laurel-bend' },
    { from: at(PASSENGER, -255, 35), id: 'west-face' },
    { from: at(PASSENGER, -255, 12), id: 'falls-girder', structure: 'bridge', style: 'steel' },
    { from: at(PASSENGER, -255, -12), id: 'ridgeway' },
    { from: at(PASSENGER, -255, -70), id: 'hemlock-tunnel', structure: 'tunnel' },
    { from: at(PASSENGER, -175, -150), id: 'north-bench' },
    { from: SPANS.passengerDepot[0], id: 'depot-main' },
    { from: SPANS.passengerDepot[1], id: 'tipple-run' },
    { from: PASSENGER.starts[5], id: 'east-bend' },
    { from: PASSENGER.starts[7], id: 'east-ridge' },
    { from: PASSENGER.starts[9], id: 'gap-bend' },
    { from: PASSENGER.starts[11], id: 'gap-east' },
  ])
  const coal = DIP
  survey.lay(COAL, coal, [
    { from: 0, id: 'hollow-mouth' },
    { from: BRANCH_AT, id: 'tipple-switch' },
    { from: SPANS.narrows[0], id: 'narrows', structure: 'bridge', style: 'steel' },
    { from: SPANS.narrows[1], id: 'river-bank' },
    { from: at(COAL, -133.5, 72), id: 'coal-bend' },
    { from: at(COAL, -192.75, 21.1), id: 'mill-girder', structure: 'bridge', style: 'steel' },
    { from: at(COAL, -192.75, 21.1) + 24, id: 'town-curve' },
    { from: SPANS.coalDepot[0], id: 'depot-coal' },
    { from: SPANS.coalDepot[1], id: 'coal-yard' },
    { from: COAL.starts[COAL.starts.length - 6], id: 'tipple-bend' },
    { from: COAL.starts[COAL.starts.length - 4], id: 'coal-ridge' },
    { from: COAL.starts[COAL.starts.length - 2], id: 'hollow-bend' },
  ])
  // The branch leaves the coal loop facing up its grade, crosses the hollow on the timber trestle
  // and climbs to the tipple siding at 3.4 %.
  const branch = SPUR
  const rise = coal.grade(BRANCH_AT) * -1
  const y0 = coal.height(BRANCH_AT)
  const top = y0 + 0.032 * (branch.length - 70) + rise * 20
  const climb = new Profile(
    [
      [-20, y0 - rise * 20],
      [20, y0 + rise * 20],
      [branch.length - 55, top],
      [branch.length, top],
    ],
    30,
  )
  const B = branch.starts
  survey.lay(
    branch,
    climb,
    [
      { from: 0, id: 'tipple-branch' },
      { from: B[1], id: 'hollow-trestle', structure: 'bridge', style: 'timber' },
      { from: B[2], id: 'tipple-lead' },
      { from: B[3], id: 'tipple-siding' },
    ],
    branch.length,
    { start: 'tipple-switch', end: 'tipple-stop' },
  )
  // The points stand for the coal loop, so both trains lap from the opening.
  const main = survey.tracks.find((t) => t.b === 'tipple-switch')
  return {
    nodes: survey.nodes,
    tracks: survey.tracks,
    switches: { 'tipple-switch': main?.id ?? '' },
  }
}

// ---- The land -------------------------------------------------------------------------------
// A dissected plateau: high ridges round the edges of the board, a lower interior where the river
// runs east under the town and turns south through a gap in the front ridge. The ground is laid
// out round the railway, as a real one is built along a valley: benches for the formation, sandstone
// cuts where it passes through a spur, and a ridge over the tunnel.

/** Smooth design heights [x, z, y], blended with Gaussian weights 50 m wide. */
const RELIEF: readonly (readonly [number, number, number])[] = [
  // The western ridge, highest over the tunnel.
  [-300, -210, 78],
  [-300, -150, 92],
  [-300, -80, 86],
  [-300, -10, 74],
  [-300, 60, 66],
  [-300, 130, 56],
  [-300, 210, 44],
  [-284, -180, 70],
  [-286, -110, 72],
  [-284, -40, 60],
  [-284, 30, 52],
  [-284, 100, 46],
  [-284, 170, 40],
  [-226, -122, 52],
  [-205, -150, 56],
  [-200, -185, 62],
  // The back ridge behind the depot.
  [-200, -210, 72],
  [-120, -210, 66],
  [-40, -210, 60],
  [40, -210, 62],
  [120, -210, 66],
  [200, -210, 70],
  [300, -210, 76],
  [-140, -190, 52],
  [-60, -192, 46],
  [40, -196, 46],
  [130, -190, 50],
  [220, -190, 56],
  // The eastern ridge.
  [300, -140, 68],
  [300, -60, 64],
  [300, 20, 58],
  [300, 100, 50],
  [300, 210, 34],
  [290, -100, 56],
  [290, -20, 50],
  [290, 60, 44],
  [260, -40, 32],
  [260, 40, 32],
  // The front ridge carries the line either side of the gap, then falls to the fascia.
  [-205, 112, 32],
  [-150, 108, 31],
  [80, 108, 30],
  [215, 110, 30],
  [-300, 210, 26],
  [-200, 210, 16],
  [-120, 210, 12],
  [40, 210, 12],
  [140, 210, 12],
  [230, 210, 16],
  [-170, 165, 20],
  [150, 168, 17],
  // The interior: the river flats, the knoll above them, the town hill and the hill across the
  // hollow from the tipple.
  [-236, -40, 21],
  [-236, 60, 20],
  [-160, -60, 22],
  [-95, -75, 31],
  [-50, -110, 26],
  [-120, -5, 16],
  [-60, 10, 15],
  [0, 0, 16],
  [50, -45, 22],
  [60, -95, 32],
  [105, -108, 35],
  [145, -100, 31],
  [195, 0, 40],
  [215, 35, 34],
  [150, 45, 22],
  [80, 48, 16],
  [-110, 70, 10],
  [-60, 68, 10],
]
/** The river's centre line from the west edge to the front, with its half-width. */
const RIVER: readonly (readonly [number, number, number])[] = [
  [-306, -10, 9],
  [-255, -1, 7],
  [-222, 11, 7],
  [-194, 8, 8],
  [-168, 18, 9],
  [-150, 37, 10],
  [-100, 45, 11],
  [-55, 47, 11],
  [-26, 55, 9],
  [-12, 64, 7],
  [-10, 72, 6.5],
  [-17, 88, 10],
  [-38, 110, 13],
  [-50, 140, 14],
  [-64, 175, 14],
  [-72, 216, 14],
]
/** The hollow's creek from its mouth above the narrows to its head, with [x, z, bed height]. */
const HOLLOW: readonly (readonly [number, number, number])[] = [
  [-16, 58, -0.6],
  [25, 40, 0.8],
  [62, 20, 1.8],
  [96, 6, 2.8],
  [130, -6, 5],
  [166, -22, 9],
  [200, -40, 13],
  [226, -64, 16],
]
/** Distance to a polyline of [x, z, width] points, and the segment position (index plus fraction). */
const near = { d: 0, t: 0, w: 0 }
function reach(line: readonly (readonly [number, number, number])[], x: number, z: number) {
  let best = Number.POSITIVE_INFINITY,
    at = 0,
    width = 0
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i],
      b = line[i + 1]
    const dx = b[0] - a[0],
      dz = b[1] - a[1]
    let t = ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)
    t = Math.max(0, Math.min(1, t))
    const ex = x - a[0] - dx * t,
      ez = z - a[1] - dz * t
    const d2 = ex * ex + ez * ez
    if (d2 < best) {
      best = d2
      at = i + t
      width = a[2] + (b[2] - a[2]) * t
    }
  }
  near.d = Math.sqrt(best)
  near.t = at
  near.w = width
  return near
}
const smin = (a: number, b: number, k: number) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - (h * h * k) / 4
}

let relief: Float32Array | undefined
/** The design relief sampled on a 5 m grid once, read bilinearly. */
function designed(x: number, z: number) {
  const step = 5,
    nx = 121,
    nz = 85
  if (!relief) {
    relief = new Float32Array(nx * nz)
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const px = -300 + i * step,
          pz = -210 + j * step
        let sum = 0,
          weight = 1e-9
        for (const [cx, cz, cy] of RELIEF) {
          const w = Math.exp(-((px - cx) ** 2 + (pz - cz) ** 2) / (2 * 50 * 50))
          sum += w * cy
          weight += w
        }
        relief[j * nx + i] = sum / weight
      }
    }
  }
  const u = Math.max(0, Math.min(nx - 1.0001, (x + 300) / step)),
    v = Math.max(0, Math.min(nz - 1.0001, (z + 210) / step))
  const i = Math.floor(u),
    j = Math.floor(v)
  const fu = u - i,
    fv = v - j
  const r = relief
  return (
    (r[j * nx + i] * (1 - fu) + r[j * nx + i + 1] * fu) * (1 - fv) +
    (r[(j + 1) * nx + i] * (1 - fu) + r[(j + 1) * nx + i + 1] * fu) * fv
  )
}

/** Planned sandstone cuts: steeper faces allowed near these points, [x, z, radius, extra slope]. */
const CUTS: readonly (readonly [number, number, number, number])[] = [[-100, -150, 34, 1.8]]
/** Spurs of the ridges that the line cuts through, as [x, z, height] points along each crest. */
const SPURS: readonly (readonly [number, number, number])[][] = [
  [
    [-104, -206, 46],
    [-100, -170, 39],
    [-96, -134, 33],
    [-92, -106, 25],
  ],
]

type Bed = { low: Float32Array; high: Float32Array; cover: Float32Array; away: Float32Array }
let bed: Bed | undefined
/**
 * The railway's formation, rasterised once on a 2 m grid as two cones round every track: the ground
 * may rise no steeper than a cut face above it and fall no steeper than a fill below it. Natural
 * slopes inside the cones are left alone. Bridges leave their gorge, and tunnels keep a ridge.
 */
/** Inside the river's channel, with a metre of bank either side. */
function inRiver(x: number, z: number) {
  const river = reach(RIVER, x, z)
  return river.d < river.w + 1
}
function formation(): Bed {
  if (bed) return bed
  const nx = 301,
    nz = 211
  const low = new Float32Array(nx * nz).fill(-1e9)
  const high = new Float32Array(nx * nz).fill(1e9)
  const cover = new Float32Array(nx * nz).fill(-1e9)
  const away = new Float32Array(nx * nz).fill(1e3)
  const network = railway()
  const graph = new RailGraph(network)
  const reach = 34
  // Ground under a bridge keeps its gorge: no approach embankment fills it.
  const bridged = new Uint8Array(nx * nz)
  for (const track of network.tracks) {
    if (track.structure !== 'bridge') continue
    const length = graph.length(track.id)
    for (let s = 3; s <= length - 3; s += 1) {
      const { x, z } = graph.sample({ track: track.id, s, dir: 1 }).position
      for (let j = Math.floor((z - 8 + 210) / 2); j <= Math.ceil((z + 8 + 210) / 2); j++) {
        for (let i = Math.floor((x - 8 + 300) / 2); i <= Math.ceil((x + 8 + 300) / 2); i++) {
          if (
            i >= 0 &&
            j >= 0 &&
            i < nx &&
            j < nz &&
            Math.hypot(-300 + 2 * i - x, -210 + 2 * j - z) < 8
          )
            bridged[j * nx + i] = 1
        }
      }
    }
  }
  // Nor does one fill the river's channel, so the water runs on from bridge to bridge.
  for (let j = 0; j < nz; j++)
    for (let i = 0; i < nx; i++) if (inRiver(-300 + 2 * i, -210 + 2 * j)) bridged[j * nx + i] = 1
  for (const track of network.tracks) {
    const length = graph.length(track.id)
    const n = Math.ceil(length)
    for (let k = 0; k <= n; k++) {
      const s = (length * k) / n
      const { x, y, z } = graph.sample({ track: track.id, s, dir: 1 }).position
      const along = Math.min(s, length - s)
      if (track.structure === 'bridge') continue
      const bore = track.structure === 'tunnel' && along > 4
      let deep = 0
      for (const [cx, cz, r, depth] of CUTS)
        deep = Math.max(deep, depth * smooth(r, r * 0.4, Math.hypot(x - cx, z - cz)))
      const i0 = Math.max(0, Math.floor((x - reach + 300) / 2)),
        i1 = Math.min(nx - 1, Math.ceil((x + reach + 300) / 2))
      const j0 = Math.max(0, Math.floor((z - reach + 210) / 2)),
        j1 = Math.min(nz - 1, Math.ceil((z + reach + 210) / 2))
      for (let j = j0; j <= j1; j++) {
        for (let i = i0; i <= i1; i++) {
          const d = Math.hypot(-300 + 2 * i - x, -210 + 2 * j - z)
          if (d > reach) continue
          const c = j * nx + i
          const out = Math.max(0, d - 3.2)
          if (bore) {
            cover[c] = Math.max(cover[c], y + 15 - 0.7 * Math.max(0, d - 8))
            continue
          }
          away[c] = Math.min(away[c], d)
          if (!bridged[c]) low[c] = Math.max(low[c], y - 0.51 - 0.68 * out)
          high[c] = Math.min(high[c], y - 0.51 + (1.15 + deep) * out)
        }
      }
    }
  }
  bed = { low, high, cover, away }
  return bed
}
type Ring = { distance: Float32Array; height: Float32Array }
let rings: Ring[] | undefined
/**
 * Each loop's signed distance (positive outside it) and the height of its formation at the nearest
 * point, on a 5 m grid. The land is laid out from these: outside the passenger loop it climbs to
 * the ridges, between the loops it falls from one formation to the other, and inside the coal loop
 * it rises into the town hill and the hills round the hollow.
 */
function loops(): Ring[] {
  if (rings) return rings
  rings = (
    [
      [PASSENGER, RISE],
      [COAL, DIP],
    ] as const
  ).map(([path, profile]) => {
    const n = Math.ceil(path.length / 2)
    const xs = new Float64Array(n),
      zs = new Float64Array(n),
      ys = new Float64Array(n)
    for (let k = 0; k < n; k++) {
      const s = (path.length * k) / n
      const p = path.at(s)
      xs[k] = p.x
      zs[k] = p.z
      ys[k] = profile.height(s) - 0.51
    }
    const distance = new Float32Array(121 * 85),
      height = new Float32Array(121 * 85)
    for (let j = 0; j < 85; j++) {
      for (let i = 0; i < 121; i++) {
        const x = -300 + 5 * i,
          z = -210 + 5 * j
        let best = Number.POSITIVE_INFINITY,
          y = 0,
          inside = false
        for (let k = 0, m = n - 1; k < n; m = k++) {
          const d = (xs[k] - x) ** 2 + (zs[k] - z) ** 2
          if (d < best) {
            best = d
            y = ys[k]
          }
          if (
            zs[k] > z !== zs[m] > z &&
            x < ((xs[m] - xs[k]) * (z - zs[k])) / (zs[m] - zs[k]) + xs[k]
          )
            inside = !inside
        }
        distance[j * 121 + i] = inside ? -Math.sqrt(best) : Math.sqrt(best)
        height[j * 121 + i] = y
      }
    }
    return { distance, height }
  })
  return rings
}
function coarse(values: Float32Array, x: number, z: number) {
  const u = Math.max(0, Math.min(119.999, (x + 300) / 5)),
    v = Math.max(0, Math.min(83.999, (z + 210) / 5))
  const i = Math.floor(u),
    j = Math.floor(v)
  const fu = u - i,
    fv = v - j
  return (
    (values[j * 121 + i] * (1 - fu) + values[j * 121 + i + 1] * fu) * (1 - fv) +
    (values[(j + 1) * 121 + i] * (1 - fu) + values[(j + 1) * 121 + i + 1] * fu) * fv
  )
}
function sample(values: Float32Array, x: number, z: number) {
  const u = Math.max(0, Math.min(299.999, (x + 300) / 2)),
    v = Math.max(0, Math.min(209.999, (z + 210) / 2))
  const i = Math.floor(u),
    j = Math.floor(v)
  const fu = u - i,
    fv = v - j,
    nx = 301
  return (
    (values[j * nx + i] * (1 - fu) + values[j * nx + i + 1] * fu) * (1 - fv) +
    (values[(j + 1) * nx + i] * (1 - fu) + values[(j + 1) * nx + i + 1] * fu) * fv
  )
}

/**
 * The bed of the river, `t` from 0 in midstream to 1 at the foot of the bank. Pools run down to
 * 2.3 m. The bed shoals between them, and where the current slackens a gravel bar slopes out of
 * the water along the bank.
 */
function riverbed(x: number, z: number, t: number) {
  const shoal = smooth(0, 0.6, noise(x / 17 - 7.1, z / 17 + 3.3))
  const bed = -2.3 * (1 - t * t) * (1 - 0.66 * shoal)
  const bar = smooth(-0.15, 0.4, noise(x / 29 + 2.9, z / 29 - 4.4)) * smooth(0.3, 0.62, t)
  return bed + (1.02 * smooth(0.5, 1, t) - 0.52 - bed) * bar
}

let hills: { steep: Float32Array; brow: Float32Array } | undefined
/** How steep the hills are over ten metres, rise over run, and the highest ground within seven. */
function survey() {
  if (hills) return hills
  const h = new Float32Array(121 * 85)
  for (let j = 0; j < 85; j++)
    for (let i = 0; i < 121; i++) h[j * 121 + i] = laid(-300 + 5 * i, -210 + 5 * j)
  const steep = new Float32Array(h.length),
    brow = new Float32Array(h.length)
  for (let j = 0; j < 85; j++)
    for (let i = 0; i < 121; i++) {
      const row = j * 121
      const west = Math.max(0, i - 1),
        east = Math.min(120, i + 1),
        north = Math.max(0, j - 1),
        south = Math.min(84, j + 1)
      steep[row + i] = Math.hypot(
        (h[row + east] - h[row + west]) / (5 * (east - west)),
        (h[south * 121 + i] - h[north * 121 + i]) / (5 * (south - north)),
      )
      let top = 0
      for (let b = north; b <= south; b++)
        for (let a = west; a <= east; a++) top = Math.max(top, h[b * 121 + a])
      brow[row + i] = top
    }
  hills = { steep, brow }
  return hills
}
/**
 * Sandstone hills climb in steps. A hard bed stands as a cliff, and the softer rock over it has
 * weathered back into a bench with soil enough for trees. So a steep hill goes up in cliffs and
 * benches that follow its beds, and ravines run down between their spurs. The face beside the line,
 * the planned cuts, the town and the banks of the river keep the shape they were given.
 */
const STEP = { rise: 15, bench: 0.2 }
function stepped(x: number, z: number, h: number) {
  const { steep, brow } = survey()
  let share =
    smooth(0.7, 1, coarse(steep, x, z)) *
    smooth(9.5, 14, sample(formation().away, x, z)) *
    smooth(9, 14, h)
  for (const [cx, cz, r] of CUTS) share *= smooth(r, r * 1.4, Math.hypot(x - cx, z - cz))
  if (!share) return h
  const u = along(x, z),
    v = uphill(x, z)
  share *= smooth(0, 14, Math.max(-52 - u, u - 72, -34 - v, v - 92))
  if (!share) return h
  const river = reach(RIVER, x, z)
  share *= smooth(9, 18, river.d - river.w)
  const spur = h + share * 8 * Math.max(0, fbm(x / 27 + 1.7, z / 27 - 5.2) - 0.3)
  // The beds dip with the ones the view paints (src/view/bedrock.ts).
  const level = (spur + 0.04 * x + 6 * noise(x / 70 + 8.3, z / 70 - 2.9)) / STEP.rise
  const t = level - Math.floor(level)
  const cliff = 0.3 + 0.2 * noise(x / 38 - 6.1, z / 38 + 3.7)
  const face = (1 - (1 - cliff) * STEP.bench) / cliff
  const climb = smin(face * t, 1 - STEP.bench * (1 - t), 0.08)
  // No cliff stands above the ground it is the edge of.
  return Math.max(h, smin(spur + share * (climb - t) * STEP.rise, coarse(brow, x, z), 1.5))
}

/**
 * Above the coal yard the outer line runs on a shelf just over the inner one, and Follow looks down
 * on the coal train across the bank behind both. A brow there would hide the engine, so the bank
 * was laid back: metres from the middle of the bend, and its rise from the outer rail.
 */
const SHOULDER = { x: 246, z: -134, r: 44, fade: 74, foot: 1.5, slope: 0.5 }
function eased(x: number, z: number, h: number) {
  const { foot, slope, r, fade } = SHOULDER
  const share = smooth(fade, r, Math.hypot(x - SHOULDER.x, z - SHOULDER.z))
  const out = share && coarse(loops()[0].distance, x, z)
  if (out <= 0) return h
  const bank =
    coarse(loops()[0].height, x, z) + foot + slope * out + 1.6 * noise(x / 19, z / 19 + 4.4)
  return h + share * (smin(h, bank, 3) - h)
}

/**
 * The bank across the double track from the chapel stands in every picture of the town. Hard beds
 * hold it up in cliffs of six to ten metres with wide shelves between them, broken by washes that drop
 * their stone in fans at its foot. It is only ever cut back, so it hides no train that it did not
 * hide before. The heights are where each cliff stands, measured along the dip of the beds.
 */
const CRAGS = { west: 106, east: 214, front: -154.5, back: -183 }
const TIERS = [17, 28.5, 36, 45, 52.5, 61, 70]
/** How much of a place lies on the bank, from 0 to 1. */
const onCrags = (x: number, z: number) =>
  smooth(CRAGS.west, CRAGS.west + 16, x) *
  smooth(CRAGS.east, CRAGS.east - 14, x) *
  smooth(CRAGS.front, CRAGS.front - 3, z) *
  smooth(CRAGS.back, CRAGS.back + 6, z)
function cragged(x: number, z: number, h: number) {
  const share = onCrags(x, z)
  if (!share) return h
  const wash = smooth(
    0.3,
    0,
    Math.abs(noise(x * 0.083, z * 0.083) + 0.34 * noise(x * 0.23, z * 0.23)),
  )
  // Buttresses stand forward between bays, so no brow runs level across the whole bank.
  const level =
    h + 0.04 * x + 5 * noise(x / 21 + 4.7, z / 40) + 1.6 * noise(x / 7.5, z / 11 - 3.1) + 1.2 * wash
  const i = TIERS.findIndex((top) => level < top)
  if (i < 1) return h
  const rise = TIERS[i] - TIERS[i - 1]
  const t = (level - TIERS[i - 1]) / rise
  // The west end of the bank is the gentler, so its shelves are wider and its cliffs still sheer.
  const shelf = 0.83 - 0.12 * smooth(126, 152, x) + 0.07 * noise(x / 17 - 8.2, i * 3.7)
  // Here and there a cliff dies out under soil and grass.
  const bare = 0.45 + 0.55 * smooth(-0.5, -0.15, noise(x / 23 + 11 * i, i * 5.3))
  const climb = t < shelf ? (0.13 * t) / shelf : 0.13 + (0.87 * (t - shelf)) / (1 - shelf)
  // What a wash brought down lies in a fan against the lowest cliff.
  const fan = 1 - 0.6 * wash * smooth(29, 24, h)
  return h - share * (bare * fan * (t - climb) * rise + 1.6 * wash * smooth(24, 30, h))
}

/** Laurel Gap's ground before cuts and the player's sculpting. */
export function laurelgapHeight(x: number, z: number) {
  return cragged(x, z, plain(x, z))
}
/** The same with the bank across from the chapel in one plane, as its woods were laid out. */
function plain(x: number, z: number) {
  return blasted(x, z, eased(x, z, stepped(x, z, laid(x, z))))
}
/** The same before the bank over the coal yard was laid back, which moves no tree elsewhere. */
function uneased(x: number, z: number) {
  return blasted(x, z, stepped(x, z, laid(x, z)))
}
/** The lie of the land as it was planned, with every hill in one plane. */
function laid(x: number, z: number) {
  const [outer, inner] = loops()
  const dp = coarse(outer.distance, x, z),
    dc = coarse(inner.distance, x, z)
  const yp = coarse(outer.height, x, z),
    yc = coarse(inner.height, x, z)
  const design = designed(x, z)
  let h: number
  if (dp > 0) h = yp + (design - yp) * smooth(0, 32, dp)
  else if (dc > 0) {
    const t = dc / (dc - dp)
    const between = yc + (yp - yc) * t
    h = between + 3.2 * t * (1 - t) * Math.max(1, design - between)
  } else h = yc + (design - yc) * smooth(0, 26, -dc)
  const grain = fbm(x / 23 + 4.1, z / 23 - 7.3) - 0.5
  const rough = fbm(x / 71 - 2.7, z / 64 + 9.1) - 0.5
  h += (grain * 5 + rough * 9) * smooth(4, 24, Math.min(Math.abs(dp), Math.abs(dc)))
  // Sandstone spurs run down from the back ridge across the line, which cuts through them.
  for (const spur of SPURS) {
    const at = reach(spur, x, z)
    const k = Math.min(spur.length - 2, Math.floor(at.t))
    const crest = spur[k][2] + (spur[k + 1][2] - spur[k][2]) * (at.t - k)
    h = -smin(-h, -(crest - 0.75 * at.d - 0.006 * at.d * at.d), 4)
  }
  // The river cuts a channel with steep rock banks, and a broad gorge where it leaves through the
  // front ridge under the viaduct.
  const river = reach(RIVER, x, z)
  const out = Math.max(0, river.d - river.w)
  // Through the gap the floor stays low, so the viaduct's towers stand their full height, and the
  // walls rise steeply to rims 220 m apart at the height of the deck.
  const gorge = smooth(84, 100, z) * smooth(205, 172, z)
  const rim = smooth(150, 128, z) * 17 * smooth(68, 104, out)
  const bank = 2.5 + (6 - 3 * gorge) * smooth(0, 8, out)
  const side = bank + out * (0.5 - 0.44 * gorge) + gorge * rim
  const valley = river.d < river.w ? riverbed(x, z, river.d / river.w) : side
  h = smin(h, valley, 4)
  // A sandstone bluff on the downstream bank, where the gorge camera stands.
  h = Math.max(h, 10.3 - 0.016 * ((x + 36) ** 2 + (z - 183) ** 2))
  // The hollow is a V cut into the hills, steepest near its mouth.
  const hollow = reach(HOLLOW, x, z)
  const i = Math.min(HOLLOW.length - 2, Math.floor(hollow.t)),
    f = hollow.t - i
  const floor = HOLLOW[i][2] + (HOLLOW[i + 1][2] - HOLLOW[i][2]) * f
  h = smin(h, floor + 0.62 * hollow.d + 0.004 * hollow.d * hollow.d, 5)
  // A knoll across the hollow from the tipple, where the town camera stands.
  h = -smin(-h, -(35.4 - 0.012 * ((x - 216) ** 2 + (z + 14) ** 2)), 3)
  h = terraced(x, z, h)
  h = yarded(x, z, h)
  h = benched(x, z, h)
  h = graded(x, z, h)
  const rail = formation()
  const low = sample(rail.low, x, z),
    high = sample(rail.high, x, z)
  h = -smin(-h, -low, 1.5)
  h = smin(h, Math.max(high, low), 1.5)
  return Math.max(h, sample(rail.cover, x, z))
}

/** The cursor of a locomotive centred over (x, z), its nose toward the heading. */
function standing(network: Network, x: number, z: number, heading: number): Cursor {
  const graph = new RailGraph(network)
  const hit = graph.nearest({ x, y: 0, z }, true)
  const ahead = hit?.tangent.x ?? 1
  const along = Math.cos(heading) * ahead + Math.sin(heading) * (hit?.tangent.z ?? 0)
  return {
    track: hit?.cursor.track ?? '',
    s: Math.round((hit?.cursor.s ?? 0) * 1000) / 1000,
    dir: along >= 0 ? 1 : -1,
  }
}

/** Laurel Gap: a standard-gauge board on Appalachian land with two loops, a branch and a town. */
export function laurelgap(): Layout {
  const network = railway()
  const trains: Train[] = [
    {
      // The passenger train opens on the viaduct, the Northern leading west across the gorge.
      id: 'laurel-limited',
      name: 'Laurel Gap Limited',
      vehicles: ['northern', 'northerntender', 'daycoach', 'daycoach', 'observation'],
      color: '#6f2a20',
      cursor: standing(network, -57, 110, Math.PI),
      speed: 8,
      throttle: 0.38,
      direction: 1,
      brake: false,
      lights: true,
    },
    {
      // The coal train climbs into the hollow just past the narrows girder, 38 m upstream of the
      // viaduct and 18 m below its deck.
      id: 'hollow-coal',
      name: 'Hollow Coal',
      vehicles: ['widecab', 'hopper', 'hopper', 'hopper', 'hopper', 'hopper', 'hopper'],
      color: '#1d1e20',
      cursor: standing(network, 9, 72, 0),
      speed: 5,
      throttle: 0.3125,
      direction: 1,
      brake: false,
      lights: true,
    },
  ]
  const layout: Layout = {
    version: 2,
    name: 'Laurel Gap',
    land: 'appalachian',
    gauge: 'standard',
    seed: 1941,
    width: 600,
    depth: 420,
    network,
    trains,
    pieces: [],
    strokes: [],
  }
  town(layout)
  layout.pieces.push(...woodland(layout))
  return layout
}

// ---- The town -------------------------------------------------------------------------------
// The brick depot faces the double track from the north. The street leaves its yard over the
// double track, climbs through a notch in the rock of the town hill and runs down between three
// terraces of company houses. The lowest lane ends at the porch of the store. Below it the tipple
// straddles the end of the branch, in a coal yard that opens on the creek, and the chapel stands
// at the head of the top terrace, above the notch.

/** The formation level along the double track. */
const YARD = DEPOT - 0.51
/** The tipple siding's direction, and the uphill side of it where the houses stand. */
const SIDING = SPUR.at(SPUR.starts[3])
const ALONG = { x: Math.cos(SIDING.heading), z: Math.sin(SIDING.heading) }
const UPHILL = { x: ALONG.z, z: -ALONG.x }
/** Houses face down the hill toward the hollow, the siding and the evening sun. */
const FACING = Math.atan2(-UPHILL.x, -UPHILL.z)
/** The town's own measure: metres along the siding from its points, and uphill of it. */
const along = (x: number, z: number) => (x - SIDING.x) * ALONG.x + (z - SIDING.z) * ALONG.z
const uphill = (x: number, z: number) => (x - SIDING.x) * UPHILL.x + (z - SIDING.z) * UPHILL.z
const onHill = (u: number, v: number) => ({
  x: SIDING.x + ALONG.x * u + UPHILL.x * v,
  z: SIDING.z + ALONG.z * u + UPHILL.z * v,
})
/** Rows of company houses: distance uphill of the siding, level, and the houses along it. The
 * top terrace runs on to the chapel. */
const TERRACES = [
  { offset: 20, level: 20.6, at: [-10, 14, 36, 52], end: 52 },
  { offset: 45, level: 24.1, at: [-12, 13.5, 26, 38], end: 46 },
  { offset: 70, level: 27.6, at: [-40.5, -27, -13.2], end: 31 },
]
/** How far each bench is level before its row, with room for a lane, and behind it. */
const FRONT = 11.2
const BACK = 7.5
/** The town hill cut into the terraces, with a steep bank between benches, fading into the hill at
 * the ends. */
function terraced(x: number, z: number, h: number) {
  const u = along(x, z),
    v = uphill(x, z)
  const fade = 10
  const ends = TERRACES.map(({ at, end }) => {
    const a = at[0] - 12,
      b = end + 12
    return smooth(a - fade, a, u) * smooth(b + fade, b, u)
  })
  const first = TERRACES[0],
    last = TERRACES[TERRACES.length - 1]
  if (v < first.offset - FRONT)
    return h + (first.level - h) * ends[0] * smooth(first.offset - FRONT - 5, first.offset - FRONT, v)
  if (v > last.offset + BACK)
    return (
      h +
      (last.level - h) *
        ends[TERRACES.length - 1] *
        smooth(last.offset + BACK + fade, last.offset + BACK, v)
    )
  for (let k = 0; k < TERRACES.length; k++) {
    const row = TERRACES[k]
    if (v <= row.offset + BACK) return h + (row.level - h) * ends[k]
    const next = TERRACES[k + 1]
    if (v < next.offset - FRONT) {
      const t = (v - row.offset - BACK) / (next.offset - row.offset - FRONT - BACK)
      const level = row.level + (next.level - row.level) * smooth(0, 1, t)
      return h + (level - h) * (ends[k] + (ends[k + 1] - ends[k]) * t)
    }
  }
  return h
}

/** The coal yard: level with the siding from the foot of the lowest terrace to the creek, so the
 * tipple stands in the open and the trains under it can be seen from across the hollow. */
const COALYARD = { west: 0, east: 62, front: -25, level: 16.2, slope: 0.5 }
function yarded(x: number, z: number, h: number) {
  const v = uphill(x, z)
  if (v > 0) return h
  const u = along(x, z)
  const { west, east, front, level, slope } = COALYARD
  const d = Math.hypot(Math.max(0, west - u, u - east), Math.max(0, front - v))
  return Math.min(h, level + slope * (d < 4 ? (d * d) / 8 : d - 2))
}

/**
 * The siding was blasted from the foot of the hill, so a rock face stands behind the coal yard with
 * a strip of grass on top. The field eases the ground down toward every rail. The face is drawn as
 * much too high here as that will take from it.
 */
const FACE = { from: 6, to: 51, foot: 5, brow: 7, back: 10.8 }
function blasted(x: number, z: number, h: number) {
  const v = uphill(x, z)
  if (v < FACE.foot || v > FACE.back) return h
  const u = along(x, z)
  const share = smooth(FACE.from - 8, FACE.from, u) * smooth(FACE.to + 8, FACE.to, u)
  if (!share) return h
  const { foot, brow, back } = FACE
  const rise = v < brow ? (0.88 * (v - foot)) / (brow - foot) : 0.88 + 0.12 * smooth(brow, back, v)
  const eased = smooth(11, GAUGES.standard.clear + 0.45, v)
  const face = COALYARD.level + (TERRACES[0].level - COALYARD.level) * (rise / (1 - eased))
  return h + (face - h) * share
}

/** The bench behind the double track, cut back into the foot of the back ridge: level from the
 * west signal to the road and 24 m deep, so the depot, the tank and the houses of the agent and
 * the section foreman stand on level ground, under a wooded bank no steeper than 29 degrees. */
const BENCH = { west: -4, east: 104, back: -174, slope: 0.55 }
function benched(x: number, z: number, h: number) {
  const d = Math.hypot(Math.max(0, BENCH.west - x, x - BENCH.east), Math.max(0, BENCH.back - z))
  // A rounded foot where the bank meets the bench.
  const rise = d < 4 ? (d * d) / 8 : d - 2
  const bank = YARD + BENCH.slope * rise
  // Only behind the track: the town hill across it keeps its own cut.
  return h + (Math.min(h, bank) - h) * smooth(-146, -154, z)
}

/** The town's streets, lanes and paths as [x, z, level] along the middle. */
type Way = { width: number; points: readonly (readonly [number, number, number])[] }
const onWay = (u: number, v: number, level: number): [number, number, number] => {
  const { x, z } = onHill(u, v)
  return [Math.round(x * 10) / 10, Math.round(z * 10) / 10, level]
}
const WAYS: readonly Way[] = [
  // A lane before each row of houses. The lowest runs from the store to the end of its terrace.
  {
    width: 3,
    points: [
      onWay(-18.5, 12.6, 20.2),
      onWay(-9, 12.6, 20.5),
      onWay(3, 12.6, 20.6),
      onWay(58, 12.6, 20.6),
    ],
  },
  {
    width: 3,
    points: [
      onWay(-20, 36.2, 24.1),
      onWay(-8, 35.8, 24.1),
      onWay(2, 35.8, 23.77),
      onWay(12, 35.8, 24.1),
      onWay(53, 35.8, 24.1),
    ],
  },
  // The top lane stops short of the notch. A cart track joins it to the next one round the west end.
  {
    width: 3,
    points: [onWay(-8, 60.8, 27.6), onWay(-45, 60.8, 27.6)],
  },
  {
    width: 2.6,
    points: [
      onWay(-33, 60.8, 27.6),
      onWay(-32, 52, 26.8),
      onWay(-27.5, 43.5, 25.4),
      onWay(-20, 36.2, 24.1),
    ],
  },
  // The path up to the chapel.
  {
    width: 1.6,
    points: [
      onWay(31, 55.4, 27.6),
      onWay(27, 55.2, 27.6),
      onWay(21, 54.4, 26.6),
      onWay(14, 53, 25.2),
      onWay(8, 51.2, 24.1),
      onWay(2, 49.5, 23.9),
    ],
  },
  // The haul road crosses the coal yard and leaves the hollow by a gap in the hill to the east.
  {
    width: 3.4,
    points: [
      onWay(5, -18, 16.2),
      onWay(17, -19.5, 16.2),
      onWay(31, -17.5, 16.2),
      onWay(46, -19, 16.2),
      onWay(58, -18, 16.2),
      [203, -61.5, 16.4],
      [210, -57.5, 16.7],
      [217, -56.5, 16.6],
      [223.5, -60.5, 16],
    ],
  },
  // The street climbs from the crossing at 11 % and falls between the houses at 15 %. It comes last,
  // so it keeps its own level where a lane joins it.
  {
    width: 4,
    points: [
      [99.5, -174, YARD],
      [98.6, -162, YARD],
      [95.8, -151.5, YARD],
      [94.6, -143.5, YARD],
      [96.4, -139.6, YARD],
      onWay(2, 86, 19.8),
      onWay(2, 76, 20.9),
      onWay(2, 64, 22.25),
      onWay(2, 48, 24.05),
      onWay(2, 38, 24.1),
      onWay(2.5, 14.5, 20.6),
      onWay(3, 12.6, 20.6),
    ],
  },
]
/**
 * Streets are dug and filled to their own level. The side of a cut starts gently, where spoil lies
 * at its foot, and steepens into rock. The side of a fill lies at the slope loose earth keeps.
 */
function graded(x: number, z: number, h: number) {
  if (x < 60 || x > 240 || z < -180 || z > -30) return h
  for (const { width, points } of WAYS) {
    const { d, w: level } = reach(points, x, z)
    const out = d - width / 2 - 0.5
    if (out > 10) continue
    h =
      out <= 0
        ? level
        : Math.max(level - 0.6 * out, Math.min(h, level + 0.55 * out + 0.28 * out * out))
  }
  return h
}

function town(layout: Layout) {
  const rng = random(layout.seed)
  const place = (kind: Kind, x: number, z: number, yaw = 0, scale = 1, lift = 0, who?: Folk) => {
    const seed = Math.floor(1e6 * rng())
    layout.pieces.push({
      id: `town-${layout.pieces.length}`,
      kind,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 1000) / 1000,
      scale,
      lift,
      seed: who ? seedFor(who, seed) : seed,
    })
  }
  const person = (who: Folk, x: number, z: number, yaw: number, lift = 0) =>
    place('traveler', x, z, yaw, 1, lift, who)
  const flatten = (x: number, z: number, radius: number, target: number) =>
    layout.strokes.push({ x, z, radius, target: Math.round(target * 100) / 100, delta: 0 })

  // The depot faces the double track, its platform coping 1.75 m from the passenger line and its
  // floor at platform height. The water tank stands west of it, and the houses of the agent and
  // the section foreman east of it on the same bench, facing the track.
  for (const x of [8, 24, 41, 58, 74]) flatten(x, -160, 13, YARD)
  place('depot', 41, -150 - 8.9 - 1.75, 0, 1, 0.91)
  place('tank', 8, -157.4)
  place('mailcart', 38.5, -154.6, Math.PI / 2, 1, 0.91)
  person('lady', 30, -154.3, -0.35, 0.91)
  person('traveller', 52.5, -153.9, -0.6, 0.91)
  place('bench', 69, -154.2)
  for (const [x, yaw] of [
    [76, 0.04],
    [90, -0.05],
  ]) {
    flatten(x, -164, 11, YARD)
    place('camphouse', x, -164, yaw)
  }
  // Searchlight signals guard each end of the double track. Crossbucks stand either side of it
  // where the street crosses, each on the right of the road about 4 m from the rails.
  place('signal', -2, -153.8)
  place('signal', -2, -141.2, Math.PI)
  place('signal', 118, -153.8)
  place('signal', 118, -141.2, Math.PI)
  place('crossbuck', 91.9, -153.9)
  place('crossbuck', 99.6, -141.1, Math.PI)

  // Three terraces of company houses step up the hill above the siding.
  for (const { offset, level, at } of TERRACES) {
    for (const u of at) {
      const { x, z } = onHill(u, offset)
      flatten(x, z, 11, level)
      place('camphouse', x, z, FACING + (rng() - 0.5) * 0.08)
    }
  }
  const head = TERRACES[TERRACES.length - 1]
  const top = onHill(head.end, head.offset - 5)
  flatten(top.x, top.z, 13, head.level)
  place('chapel', top.x, top.z, FACING)
  // The store looks down the lowest lane from the end of it.
  const store = onHill(-27.5, 11.5)
  const seat = onHill(-19.1, 14.2),
    gossip = onHill(-17.6, 8.4)
  flatten(store.x, store.z, 11, 20.2)
  place('store', store.x, store.z, FACING + Math.PI / 2)
  place('bench', seat.x, seat.z, FACING + Math.PI / 2)
  person('miner', gossip.x, gossip.z, FACING - Math.PI / 2 + 0.5)

  // The tipple straddles the siding, black with dust, with heaps of coal about the yard.
  const plant = onHill(27.5, 0)
  place('tipple', plant.x, plant.z, -Math.atan2(ALONG.z, ALONG.x), 1, 0.51)
  // Heaps run together into two long stockpiles beside the siding, clear of the plant between them.
  for (const [u, v, scale] of [
    [0.5, -8.5, 1.2],
    [5.5, -10, 1.75],
    [11, -10.5, 1.55],
    [16, -9, 1.1],
    [40.5, -10, 1.25],
    [45.5, -11, 1.8],
    [51.5, -11.5, 1.95],
    [57, -10, 1.35],
  ]) {
    const p = onHill(u, v)
    place('coalpile', p.x, p.z, FACING + (rng() - 0.5) * 0.5, scale)
  }

  // The watchman who walks the viaduct after every train lives below it on the river bank. By
  // night the lamp on that porch is the one light in the gorge.
  const watchman = { x: -14, z: 127 }
  flatten(watchman.x, watchman.z, 11, 6.3)
  place('camphouse', watchman.x, watchman.z, 0.2)
  person('trackman', -18.2, 135.6, -2.6)
  place('bench', -8.4, 136.4, 0.2)

  // The agent checks the time and a girl waves the train in. A section hand stands clear of it by
  // the crossing. Up the hill the shift is walking home.
  person('agent', 35.4, -153.2, 0.3, 0.91)
  person('child', 31.1, -153.4, 0.15, 0.91)
  person('trackman', 103.6, -154.6, -0.35)
  for (const [who, u, v, turn] of [
    ['miner', 16.5, 13, -1.9],
    ['collier', 18.1, 12.2, -1.5],
    ['lady', -20.6, 8.9, 1.2],
    ['child', 27.4, 13.6, 0.4],
  ] as const) {
    const { x, z } = onHill(u, v)
    person(who, x, z, FACING + turn)
  }

  layout.lanes = [
    ...WAYS.map(({ width, points }) => ({
      width,
      points: points.map(([x, z]): [number, number] => [x, z]),
    })),
    // The watchman's path, up from the water and off to the woods.
    {
      width: 1.6,
      points: [
        [-26, 138.5],
        [-19, 137],
        [-12, 135.8],
        [-2, 136.5],
        [14, 131],
        [44, 126],
      ],
    },
  ]
}

// ---- The forest -----------------------------------------------------------------------------
// Some 1,200 trees stand back from the line and keep the trains in sight (`skyline`). Away from it
// they close over the slopes in drifts that follow the ground: red maple by
// water, tulip poplar in the coves and on the lower slopes, oak on the ridges, hemlock in the
// ravines with laurel thickets beneath, and a few green holdouts. Open ground is only where people
// cleared it: the town, the right of way and the river.

/**
 * Where the fixed review cameras look (docs/laurelgap.md), kept free of trees though not of laurel:
 * circles [x, z, radius] along each sightline.
 */
function sights(layout: Layout): [number, number, number][] {
  const line = (ax: number, az: number, bx: number, bz: number, r0: number, r1: number) => {
    const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 5)
    return Array.from({ length: n + 1 }, (_, k): [number, number, number] => [
      ax + ((bx - ax) * k) / n,
      az + ((bz - az) * k) / n,
      r0 + ((r1 - r0) * k) / n,
    ])
  }
  // The gorge camera stands 70 m downstream of mid-span and looks through the viaduct to the narrows.
  const deck = PASSENGER.at((SPANS.viaduct[0] + SPANS.viaduct[1]) / 2)
  const circles = [
    ...line(deck.x, deck.z + 72, deck.x, deck.z, 9, 34),
    ...line(deck.x - 22, deck.z - 4, deck.x - 22, deck.z - 36, 18, 18),
    ...line(deck.x + 22, deck.z - 4, deck.x + 22, deck.z - 36, 18, 18),
  ]
  // The whole viaduct stands over brush and rock, so its towers and their shadows read from above.
  const [east, west] = SPANS.viaduct.map((s) => PASSENGER.at(s))
  circles.push(...line(east.x - 8, east.z, west.x + 8, west.z, 22, 22))
  // The town camera looks across the hollow at the tipple, the terraces and the chapel.
  const tipple = layout.pieces.find((p) => p.kind === 'tipple')
  const chapel = layout.pieces.find((p) => p.kind === 'chapel')
  if (tipple && chapel) {
    const eye = { x: tipple.x + 62 * 0.6, z: tipple.z + 62 * 0.8 }
    // A wedge narrower than the frame, so the knoll's trees frame its edges without hiding the
    // plant, the terraces or the chapel.
    circles.push(...line(eye.x, eye.z, tipple.x, tipple.z, 8, 30))
    circles.push(...line(eye.x, eye.z, chapel.x, chapel.z, 8, 48).slice(0, 18))
  }
  // Not a camera but the sun: late in the afternoon it shines low along the double track onto the
  // front of the depot, across the pasture between the rails and the town.
  circles.push(...line(60, -139, 106, -139, 6, 6), ...line(76, -129, 108, -122, 8, 8))
  return circles
}

/**
 * The height that crowns must stay under for the train to be seen, on a two-metre grid. The woods
 * exist to be looked at with a train in them, so every place a train can be draws lines to where
 * each view of the game puts its camera (src/view/cameras.ts), and a tree under a line stops short
 * of it. Follow rides 44 m off on the sunny side, which changes as the line turns, so both sides
 * count, each way. Trackside stands beside the rails and the overview looks across from the
 * south-east, or on an upright phone down from the east.
 */
function skyline(graph: RailGraph, layout: Layout, ground: (x: number, z: number) => number) {
  const { width, depth, network } = layout
  const nx = width / 2 + 1,
    nz = depth / 2 + 1
  const tops = new Float32Array(nx * nz).fill(1e9)
  type Spot = { x: number; y: number; z: number }
  const line = (a: Spot, b: Spot, reach = 90) => {
    const flat = Math.hypot(b.x - a.x, b.z - a.z)
    // A little beyond the lens too, or a crown beside it fills the frame.
    const far = Math.min(flat + 5, reach)
    for (let d = 0; d <= far; d += 1.5) {
      const t = d / flat
      const i = Math.round((a.x + (b.x - a.x) * t + width / 2) / 2),
        j = Math.round((a.z + (b.z - a.z) * t + depth / 2) / 2)
      if (i < 0 || j < 0 || i >= nx || j >= nz) return
      tops[j * nx + i] = Math.min(tops[j * nx + i], a.y + (b.y - a.y) * t)
    }
  }
  for (const { id, structure } of network.tracks) {
    if (structure === 'tunnel') continue
    const length = graph.length(id)
    for (let s = 0; s <= length; s += 3)
      for (const dir of [1, -1] as const) {
        const cursor = { track: id, s, dir }
        const { position: p, tangent: t } = graph.sample(cursor)
        const train = [-80, -64, -48, -36, -24, -12, 0, 8].map((d) => {
          const { x, y, z } = graph.sample(graph.offset(cursor, d)).position
          return { x, y: y + 1.6, z }
        })
        const beside = (along: number, out: number, y: number) => ({
          x: p.x + t.x * along - t.z * out,
          y,
          z: p.z + t.z * along + t.x * out,
        })
        // Upright screens look a little further from ahead, and on a curve the lens lags behind.
        for (const bearing of [0.4, 0.6, 0.85, 1.05]) {
          const along = 42 * Math.sin(bearing) - 7,
            out = 42 * Math.cos(bearing)
          for (const side of [out, -out]) {
            // The lens rises until it clears the bank, as Sight makes it do.
            let rise = 0.27
            for (let d = 4; d <= 42; d += 2) {
              const at = beside((along * d) / 42, (side * d) / 42, 0)
              rise = Math.max(rise, (ground(at.x, at.z) + 1.25 - p.y - 1.85) / d)
            }
            const eye = beside(along, side, p.y + 1.85 + Math.min(rise, 1.8) * 42)
            for (const car of train) line(car, eye)
          }
        }
        for (const side of [10.3, -10.3]) {
          const at = beside(0, side, 0)
          const floor = ground(at.x, at.z)
          // At the end of a bridge this lens drops below the deck.
          const eye = { ...at, y: floor < p.y - 5 ? p.y - 2.3 : Math.max(p.y + 1.4, floor + 2.1) }
          for (const d of [-40, -24, 24, 40, 52]) {
            const { x, y, z } = graph.sample(graph.offset(cursor, d)).position
            line({ x, y: y + 1.6, z }, eye)
          }
        }
        // The overview stands low in the south-east and looks at the lit face of the viaduct, so
        // the woods before the bridge also leave its towers in sight.
        const mark = { x: p.x, y: p.y + (id === 'viaduct' ? -18 : 1.6), z: p.z }
        line(mark, { x: 213, y: 240, z: 542 }, 75)
        line({ x: p.x, y: p.y + 1.6, z: p.z }, { x: 700, y: 1160, z: 0 }, 40)
      }
  }
  /** The lowest line over a crown this wide. */
  return (x: number, z: number, r: number) => {
    let low = 1e9
    for (let i = Math.ceil((x - r + width / 2) / 2); i <= (x + r + width / 2) / 2; i++)
      for (let j = Math.ceil((z - r + depth / 2) / 2); j <= (z + r + depth / 2) / 2; j++)
        if (i >= 0 && j >= 0 && i < nx && j < nz) low = Math.min(low, tops[j * nx + i])
    return low
  }
}

/** Crown radius and height in metres at scale 1, as the woods draw them. */
const CROWN: Partial<Record<Kind, [number, number]>> = {
  oak: [6.6, 18],
  maple: [5.3, 15],
  birch: [5.3, 15],
  poplar: [4.3, 24],
  pine: [3.6, 16],
}
/** The grassy ridge behind the falls bridge, open to the sky as the train comes off it. */
const OPEN = { x: -258, z: 62, r: 52 }
/** The smallest tree worth standing at the foot of a taller wood. */
const SMALL = 0.3

/** How strongly a bank must invite laurel before a thicket closes over it. */
const THICKET = 0.95

let forest: Placement[] | undefined
function woodland(layout: Layout): Placement[] {
  if (!forest) forest = grow(layout)
  return forest.map((p) => ({ ...p }))
}

function grow(layout: Layout): Placement[] {
  const { width, depth } = layout
  const nx = width / 2 + 1,
    nz = depth / 2 + 1
  const free = new Float32Array(nx * nz).fill(1e9)
  const cell = (x: number, z: number) =>
    Math.round((z + depth / 2) / 2) * nx + Math.round((x + width / 2) / 2)
  const keep = (x: number, z: number, r: number) => {
    for (let i = Math.floor((x - r + width / 2) / 2); i <= Math.ceil((x + r + width / 2) / 2); i++) {
      for (
        let j = Math.floor((z - r + depth / 2) / 2);
        j <= Math.ceil((z + r + depth / 2) / 2);
        j++
      ) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue
        const d = Math.hypot(-width / 2 + 2 * i - x, -depth / 2 + 2 * j - z)
        free[j * nx + i] = Math.min(free[j * nx + i], d - r)
      }
    }
  }
  // Clear the right of way, the town and its streets, and the camera sightlines.
  const graph = new RailGraph(layout.network)
  for (const { id, structure } of layout.network.tracks) {
    const length = graph.length(id)
    for (let s = 0; s <= length; s += 2) {
      const p = graph.sample({ track: id, s, dir: 1 }).position
      keep(p.x, p.z, structure === 'bridge' ? 13 : 7)
    }
  }
  for (const p of layout.pieces)
    keep(p.x, p.z, p.kind === 'coalpile' ? 6 : p.kind === 'depot' ? 22 : 12)
  for (const { width: w, points } of layout.lanes ?? []) {
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1],
        [bx, bz] = points[i]
      const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 2)
      for (let k = 0; k <= n; k++) keep(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n, w / 2 + 2)
    }
  }
  for (let u = COALYARD.west + 6; u < COALYARD.east; u += 6)
    for (const v of [-6, -13, -20]) keep(onHill(u, v).x, onHill(u, v).z, 6)
  const view = new Float32Array(nx * nz).fill(1e9)
  for (const [x, z, r] of sights(layout)) {
    for (let i = Math.floor((x - r + width / 2) / 2); i <= Math.ceil((x + r + width / 2) / 2); i++) {
      for (
        let j = Math.floor((z - r + depth / 2) / 2);
        j <= Math.ceil((z + r + depth / 2) / 2);
        j++
      ) {
        if (i < 0 || j < 0 || i >= nx || j >= nz) continue
        const d = Math.hypot(-width / 2 + 2 * i - x, -depth / 2 + 2 * j - z)
        view[j * nx + i] = Math.min(view[j * nx + i], d - r)
      }
    }
  }

  const rng = random(2500)
  const pieces: Placement[] = []
  const put = (kind: Kind, x: number, z: number, yaw: number, scale: number, seen = false) => {
    if (kind === 'laurel' && !seen && !fitted(kind, x, z, scale, scale)) return
    pieces.push({
      id: `wood-${pieces.length}`,
      kind,
      x: Math.round(x * 100) / 100,
      z: Math.round(z * 100) / 100,
      yaw: Math.round(yaw * 1000) / 1000,
      scale: Math.round(scale * 100) / 100,
      lift: 0,
      seed: Math.floor(1e6 * rng()),
    })
  }
  // The woods are laid out on the hills as they were planned. The cliffs then shed what stood in
  // their way, and their benches are planted last, so the steps move no tree anywhere else.
  const ground = (x: number, z: number) => blasted(x, z, laid(x, z))
  const water = (x: number, z: number) =>
    Math.min(Math.max(0, reach(RIVER, x, z).d - reach(RIVER, x, z).w), reach(HOLLOW, x, z).d)
  const spacing = 9.3
  const under = skyline(graph, layout, ground)
  /** The size at which a tree here leaves the train in sight, up to the one it would have. */
  const fitted = (kind: Kind, x: number, z: number, scale: number, least = SMALL) => {
    const [radius, height] = CROWN[kind] ?? [1.4, 2.2]
    const y = ground(x, z)
    for (let size = scale; size >= least; size -= 0.06)
      if (y + height * size < under(x, z, radius * size + 1)) return size
  }
  type Spot = { x: number; z: number; y: number; slope: number; score: number[] }
  const spots: Spot[] = []
  for (let gz = -depth / 2 + 4; gz < depth / 2 - 4; gz += spacing) {
    for (let gx = -width / 2 + 4; gx < width / 2 - 4; gx += spacing) {
      const x = gx + (rng() - 0.5) * spacing * 0.8,
        z = gz + (rng() - 0.5) * spacing * 0.8
      if (Math.abs(x) > width / 2 - 3 || Math.abs(z) > depth / 2 - 3) continue
      const edge = Math.min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z))
      const room = free[cell(x, z)]
      const y = ground(x, z)
      if (y < 1.5) continue
      const gx1 = ground(x + 2, z) - ground(x - 2, z),
        gz1 = ground(x, z + 2) - ground(x, z - 2)
      const slope = Math.hypot(gx1, gz1) / 4
      const ring =
        (ground(x + 15, z) + ground(x - 15, z) + ground(x, z + 15) + ground(x, z - 15)) / 4 - y
      // The steepest faces are bare bedrock, which the view lays ledge by ledge
      // (src/view/bedrock.ts). Only laurel finds a hold there, and not on the sheer ones. Loose
      // outcrops break through the forest floor along the ridges.
      const rock = noise(x / 19 + 3.3, z / 19 - 8.1)
      const seen = view[cell(x, z)] < 0
      if (slope > 1.05) {
        if (room > 1 && slope < 1.2 && rng() < 0.4)
          put('laurel', x, z, rng() * 6.28, 0.8 + 0.5 * rng())
        continue
      }
      if (!seen && ring < -1.4 && rock > 0.36 && slope > 0.25 && room > 1.5 && rng() < 0.7) {
        put('outcrop', x, z, Math.atan2(gz1, gx1) + Math.PI / 2, 0.75 + 0.6 * rng())
        continue
      }
      if (seen) continue
      if (room < 0 || edge < 7.5) {
        // Laurel grows into the edge of a clearing and the fascia, but no tree stands in either.
        if (room > -1 && slope > 0.35 && rng() < 0.3)
          put('laurel', x, z, rng() * 6.28, 0.7 + 0.5 * rng())
        continue
      }
      const wet = smooth(28, 5, water(x, z))
      const cove = smooth(0, 4, ring),
        crest = smooth(0, 4, -ring)
      const north = smooth(0, 0.4, -gz1 / 4)
      const drift = (k: number) => noise(x / 46 + 17 * k, z / 46 - 11 * k)
      spots.push({
        x,
        z,
        y,
        slope,
        score: [
          1.2 * wet + 0.6 * drift(1),
          0.8 * cove + 0.5 * smooth(26, 12, y) + 0.6 * drift(2),
          1.0 * crest + 0.7 * smooth(22, 40, y) + 0.6 * drift(3),
          0.9 * cove * wet + 0.5 * north + 0.5 * wet + 0.6 * drift(4),
          0.9 * drift(5),
        ],
      })
    }
  }
  // In front of a camera laurel and rhododendron close over whole banks, the steep ones first, and
  // leave open broomsedge between one thicket and the next. A thicket is one dark mass: shoulder to
  // shoulder at two metres, tallest at its heart. It keeps low in the middle of a sightline and
  // crowds in from the sides, so it frames what the camera came for.
  const brush = random(2501)
  for (let gz = -depth / 2 + 3; gz < depth / 2 - 3; gz += 2) {
    for (let gx = -width / 2 + 3; gx < width / 2 - 3; gx += 2) {
      const x = gx + (brush() - 0.5) * 1.6,
        z = gz + (brush() - 0.5) * 1.6
      const inside = -view[cell(x, z)]
      if (inside <= 0 || free[cell(x, z)] < 1 || ground(x, z) < 0.8) continue
      const slope =
        Math.hypot(ground(x + 1, z) - ground(x - 1, z), ground(x, z + 1) - ground(x, z - 1)) / 2
      if (slope > 1.25) continue
      const flank = smooth(17, 2, inside)
      const close =
        noise(x / 21 + 5.7, z / 21 + 2.3) +
        0.35 * noise(x / 7 - 3.1, z / 7) +
        0.8 * smooth(0.25, 0.8, slope) +
        0.55 * flank
      const heart = smooth(THICKET, THICKET + 0.5, close)
      if (close > THICKET)
        put(
          'laurel',
          x,
          z,
          brush() * 6.28,
          (0.62 + heart * (0.4 + 0.35 * flank)) * (0.9 + 0.2 * brush()),
        )
    }
  }

  // Fit one bias per species so the forest holds the section 4.1 mix, then give each spot the
  // species that suits it best. Drifts come from the ground and from slow noise, never from chance.
  const KINDS: readonly Kind[] = ['maple', 'poplar', 'oak', 'pine', 'birch']
  const share = [0.3, 0.2, 0.25, 0.15, 0.1]
  const bias = [0, 0, 0, 0, 0]
  const pick = (spot: Spot) => {
    let best = 0
    for (let k = 1; k < 5; k++) if (spot.score[k] + bias[k] > spot.score[best] + bias[best]) best = k
    return best
  }
  // Wide crowns fit beside the line less often, so the mix is taken over the trees that will stand.
  const fits = spots.map(({ x, z }) => KINDS.map((kind) => !!fitted(kind, x, z, SMALL)))
  for (let round = 0; round < 80; round++) {
    const count = [0, 0, 0, 0, 0]
    let all = 0
    for (const [i, spot] of spots.entries()) {
      const k = pick(spot)
      if (!fits[i][k]) continue
      count[k]++
      all++
    }
    for (let k = 0; k < 5; k++) bias[k] += 0.4 * (share[k] - count[k] / all)
  }
  for (const spot of spots) {
    const kind = KINDS[pick(spot)]
    const { x, z, y, slope } = spot
    const tall = kind === 'poplar' ? 1.08 : 1
    const exposed = 1 - 0.18 * smooth(30, 50, y)
    const yaw = rng() * 6.28
    // A wood of all ages: many trees in their prime, some still coming up, and here and there an
    // old one that stands over the rest.
    const age = rng()
    const size = fitted(kind, x, z, (0.88 + 0.4 * age + 0.2 * age ** 4) * tall * exposed)
    if (!size) {
      // Open ground beside the line grows laurel in drifts, with broomsedge between them.
      const drift = noise(x / 24 - 9.2, z / 24 + 3.7) + 0.6 * slope
      const n = drift > 0.05 ? 2 + Math.floor(3 * smooth(0.05, 0.6, drift) + 1.4 * rng()) : 0
      for (let k = 0; k < n; k++) {
        const a = rng() * 6.28,
          far = 4.2 * Math.sqrt(rng())
        const lx = x + Math.cos(a) * far,
          lz = z + Math.sin(a) * far
        if (free[cell(lx, lz)] > 0.5 && ground(lx, lz) > 0.8)
          put('laurel', lx, lz, rng() * 6.28, 0.7 + 0.6 * rng())
      }
      continue
    }
    put(kind, x, z, yaw, size)
    // Laurel and rhododendron thickets crowd the steep banks under the hemlocks and by water.
    if ((kind === 'pine' || spot.score[0] > 1) && slope > 0.28 && rng() < 0.3) {
      const n = 2 + Math.floor(rng() * 2)
      for (let k = 0; k < n; k++) {
        const a = rng() * 6.28,
          r = 2.5 + rng() * 2.5
        const lx = x + Math.cos(a) * r,
          lz = z + Math.sin(a) * r
        if (free[cell(lx, lz)] > 0.5 && ground(lx, lz) > 0.8)
          put('laurel', lx, lz, rng() * 6.28, 0.75 + 0.5 * rng())
      }
    }
  }

  const slopeAt = (x: number, z: number, height = uneased) =>
    Math.hypot(height(x + 1, z) - height(x - 1, z), height(x, z + 1) - height(x, z - 1)) / 2
  const stands = pieces.filter((p) => slopeAt(p.x, p.z) < 1.3)
  // Young trees of the wood above stand along the benches, and laurel holds on where a bench
  // steepens into the next cliff.
  const seeds = random(2502)
  const { steep } = survey()
  const older = stands.filter((p) => p.kind !== 'laurel' && p.kind !== 'outcrop')
  pieces.length = 0
  for (let gz = -depth / 2 + 6; gz < depth / 2 - 6; gz += 5) {
    for (let gx = -width / 2 + 6; gx < width / 2 - 6; gx += 5) {
      const x = gx + (seeds() - 0.5) * 3.6,
        z = gz + (seeds() - 0.5) * 3.6,
        dice = seeds()
      if (coarse(steep, x, z) < 0.75 || free[cell(x, z)] < 1.5 || view[cell(x, z)] < 0) continue
      const slope = slopeAt(x, z)
      if (slope > 1.25 || uneased(x, z) < 2) continue
      let kin = older[0],
        gap = Number.POSITIVE_INFINITY
      for (const p of older) {
        const d = (p.x - x) ** 2 + (p.z - z) ** 2
        if (d < gap) {
          gap = d
          kin = p
        }
      }
      if (slope < 0.6) {
        const yaw = seeds() * 6.28
        const size = fitted(kin.kind, x, z, 0.66 + 0.3 * seeds())
        if (size && gap > 27 && dice < 0.9) put(kin.kind, x, z, yaw, size)
      } else if (dice < 0.45) put('laurel', x, z, seeds() * 6.28, 0.7 + 0.55 * seeds())
    }
  }
  const benches = pieces.map((p, i) => ({ ...p, id: `bench-${i}` }))
  pieces.length = 0
  // The woods never stop in a line. Knee-high huckleberry and laurel run out from their edge in
  // loose drifts and gather in the gullies. Planted last, so they move nothing else, and low
  // enough for the trains to stand clear above them.
  const low = random(2503)
  const woods = [...older, ...benches.filter((p) => p.kind !== 'laurel')]
  for (let gz = -depth / 2 + 5; gz < depth / 2 - 5; gz += 3.4) {
    for (let gx = -width / 2 + 5; gx < width / 2 - 5; gx += 3.4) {
      const x = gx + (low() - 0.5) * 3,
        z = gz + (low() - 0.5) * 3,
        dice = low()
      if (free[cell(x, z)] < 0.5 || view[cell(x, z)] < 0 || uneased(x, z) < 1.5) continue
      if (Math.hypot(x - OPEN.x, z - OPEN.z) < OPEN.r || slopeAt(x, z) > 1.05) continue
      let near = 99
      for (const p of woods) near = Math.min(near, Math.hypot(p.x - x, p.z - z))
      if (near < 3) continue
      const ring =
        (ground(x + 9, z) + ground(x - 9, z) + ground(x, z + 9) + ground(x, z - 9)) / 4 - ground(x, z)
      const edge = smooth(16, 4, near),
        gully = smooth(0.3, 1.8, ring)
      const drift = smooth(0.12, 0.5, noise(x / 13 + 2.9, z / 13 - 6.1))
      if (dice < 0.2 * drift * Math.max(edge, 0.8 * gully))
        put('laurel', x, z, low() * 6.28, 0.27 + 0.17 * low())
    }
  }
  // The smallest, and those along the back edge of the board, are left out: a board draws only so
  // many shrubs, and the cliffs across from the chapel show theirs in every picture of the town.
  const cover = pieces
    .map((p, i) => ({ ...p, id: `cover-${i}` }))
    .filter((p) => p.scale > 0.28 && p.z > -181)
  pieces.length = 0
  // The hills behind the line face the overview across the whole board. Where the lines of sight
  // leave room, young trees of the wood above come down over their shoulders in clumps, and laurel
  // closes over what is too steep or too much in view for them.
  const last = random(2504)
  const growing = [...woods]
  for (let gz = -depth / 2 + 6; gz < 40; gz += 4.6) {
    for (let gx = -width / 2 + 6; gx < width / 2 - 6; gx += 4.6) {
      const x = gx + (last() - 0.5) * 3.8,
        z = gz + (last() - 0.5) * 3.8,
        dice = last(),
        age = last(),
        yaw = last() * 6.28
      const back = Math.max(smooth(-78, -98, z), smooth(192, 212, x))
      if (dice > 0.68 * back || free[cell(x, z)] < 1.5 || view[cell(x, z)] < 0) continue
      const slope = slopeAt(x, z, plain)
      if (slope > 1.7 || plain(x, z) < 2) continue
      let kin = growing[0],
        gap = Number.POSITIVE_INFINITY
      let own = gap
      for (const p of growing) {
        const d = Math.hypot(p.x - x, p.z - z)
        gap = Math.min(gap, d)
        if (p.kind !== 'laurel' && d < own) {
          own = d
          kin = p
        }
      }
      const clump = noise(x / 17 + 6.3, z / 17 - 1.8) + 0.5 * noise(x / 41 - 4.4, z / 41 + 8.8)
      if (gap > 4 && own > 6.5 && slope < 0.8 && clump > -0.12) {
        // Red maple comes up among the oaks of a ridge before their own young do.
        const kind = kin.kind === 'oak' && age > 0.4 ? 'maple' : kin.kind
        const size = fitted(kind, x, z, 0.5 + 0.4 * age)
        if (size) {
          put(kind, x, z, yaw, size)
          growing.push(pieces[pieces.length - 1])
          continue
        }
      }
      // A thicket stands as high as the line of sight over it allows, down to the knee.
      if (gap > (slope > 1.15 ? 4.2 : 3.1) && clump > 0.08) {
        const size = fitted('laurel', x, z, 0.6 + 0.6 * age)
        if (size) {
          put('laurel', x, z, yaw, size)
          growing.push(pieces[pieces.length - 1])
        }
      }
    }
  }
  const shoulders = pieces.map((p, i) => ({ ...p, id: `shoulder-${i}` }))
  pieces.length = 0
  // The cliffs across from the chapel shed what stood on them. Laurel closes over the shelves in
  // low thickets that hang over the brows, and great blocks lie where they came down at the foot.
  const crags = random(2505)
  const steepAt = (x: number, z: number) => slopeAt(x, z, laurelgapHeight)
  const wood = stands
    .concat(benches, cover, shoulders)
    .filter((p) => onCrags(p.x, p.z) < 0.3 || steepAt(p.x, p.z) < 0.95)
  for (let gz = CRAGS.back + 2; gz < CRAGS.front; gz += 1.9) {
    for (let gx = CRAGS.west + 4; gx < CRAGS.east - 4; gx += 1.9) {
      const x = gx + (crags() - 0.5) * 1.5,
        z = gz + (crags() - 0.5) * 1.5,
        dice = crags(),
        size = crags(),
        yaw = crags() * 6.28
      if (onCrags(x, z) < 0.5 || free[cell(x, z)] < 0.2) continue
      const slope = steepAt(x, z)
      if (slope > 0.9) continue
      const near = Math.min(...[...wood, ...pieces].map((p) => Math.hypot(p.x - x, p.z - z)))
      // How far the ground climbs just behind, and how far it falls away in front.
      const y = laurelgapHeight(x, z)
      const wall = laurelgapHeight(x, z - 2.6) - y,
        drop = y - laurelgapHeight(x, z + 2.4)
      // What stands no higher than the bank did before it was cut back hides nothing new.
      const room = Math.max(plain(x, z), under(x, z, 1.4)) - y
      if (y < 25.5 && wall > 2) {
        if (near > 2.6 && dice < 0.6) put('outcrop', x, z, yaw, 0.3 + 0.4 * size * size)
      } else if (near > 1.95 && (drop > 0.8 || wall > 1.2)) {
        const thick = noise(x / 11 + 1.3, z / 6 - 7.7)
        const tall = Math.min(0.5 + 0.75 * size, room / 2.2)
        // Where a cliff leaves the height for it, a young tree has come up out of the scrub.
        const sapling = Math.min(0.34 + 0.2 * size, room / 15)
        if (dice > 0.8 && near > 2.6 && sapling > 0.24)
          put(size > 0.5 ? 'maple' : 'birch', x, z, yaw, sapling)
        else if (thick > -0.22 && dice < 0.9 && tall > 0.3) put('laurel', x, z, yaw, tall, true)
      }
    }
  }
  return wood.concat(pieces.map((p, i) => ({ ...p, id: `crag-${i}` })))
}
