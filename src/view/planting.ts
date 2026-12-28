import { Color } from 'three'
import { type Field, surfaceY } from '../world/field.ts'
import { hypot, max, min, mix, noise, PI, random, sin, smooth } from '../world/math.ts'
import type { Placement } from '../world/types.ts'

// How each tree of an Appalachian wood grew. The layout only says where a tree stands and what
// it is. Its neighbours decide the rest: a tree among others has a high crown on a clear trunk,
// one at the edge of a clearing keeps its branches almost to the ground on the open side, and
// young trees fill the gaps the old ones leave. Nothing here draws; see woodland.ts.

export const SPECIES = ['oak', 'maple', 'poplar', 'hemlock', 'laurel', 'rhododendron'] as const
export type Species = (typeof SPECIES)[number]
/** What grows as a mound on the ground rather than as a crown on a trunk. */
export const SHRUBS: ReadonlySet<Species> = new Set<Species>(['laurel', 'rhododendron'])
export type Stone = 'outcrop' | 'coalpile'

/** The models of tools/woodland. The first of a pair grew in a wood, the second at its edge. */
const FORMS: Record<Species, readonly string[]> = {
  oak: ['oak1', 'oak2'],
  maple: ['maple1', 'maple2'],
  poplar: ['poplar1', 'poplar2'],
  hemlock: ['hemlock1', 'hemlock2'],
  laurel: ['laurel1'],
  rhododendron: ['rhododendron1'],
}
export const SAPLING = 'sapling1'
/** How much further than the crown as a whole its longest bough reaches. */
export const SPREAD = 1.28
/** Crown radius and height in metres at scale 1, as the editor's scenery table has them. */
const SIZE: Record<Species, { radius: number; height: number }> = {
  oak: { radius: 6.6, height: 18 },
  maple: { radius: 5.3, height: 15 },
  poplar: { radius: 4.3, height: 24 },
  hemlock: { radius: 3.6, height: 16 },
  laurel: { radius: 1.4, height: 2.2 },
  rhododendron: { radius: 1.4, height: 2.2 },
}

/** One plant on the table: everything its levels of detail share. */
export type Plant = {
  model: string
  /** Part of the saved layout, ahead of all the young growth in planting order. */
  placed?: true
  /** The foot of the plant and its turn. */
  x: number
  y: number
  z: number
  yaw: number
  /** Crown radius and height in metres. */
  radius: number
  height: number
  /** How the ground rises where it stands, metres up for a metre along x and z. */
  grade: [number, number]
  /** What it is, for the young trees that come up between. */
  species: Species
  /** The autumn colour of its sunlit leaves, and of those that turn later. */
  hue: [Color, Color]
  /** How closely other crowns press round it, 0 to 1. */
  crowd: number
}

/** What stands for a kind of piece on this land, if the woods draw it at all. */
export function woodlandKind(kind: Placement['kind'], autumn: boolean): Species | Stone | undefined {
  switch (kind) {
    case 'oak':
    case 'maple':
    case 'poplar':
    case 'laurel':
    case 'outcrop':
    case 'coalpile':
      return kind
    // The layout uses pine for eastern hemlock and birch for green holdouts.
    case 'pine':
    case 'larch':
      return autumn ? 'hemlock' : undefined
    case 'birch':
      return autumn ? 'maple' : undefined
  }
}

// Section 4.1 of the plan gives the colours the eye should see on a crown in the low sun, after
// the haze and the film have had their say. These are the leaves that come out that way, found by
// running the picture backwards and checked on rendered crowns. Each row has the two ends of a
// species' range, then the colour of the leaves inside the crown that turn later.
const paints = (...hex: string[]) => hex.map((c) => new Color(c))
const PALETTE = {
  redMaple: paints('#ac554b', '#c56347', '#c08a55'),
  sugarMaple: paints('#da8f3e', '#f9b43a', '#dcaa52'),
  poplar: paints('#eec246', '#dcb34c', '#c0ad5a'),
  oak: paints('#8f6249', '#a0724c', '#a08452'),
  holdout: paints('#6f9059', '#7d9a5c', '#a3a95e'),
  hemlock: paints('#566f49', '#617a4d', '#7a8f59'),
  laurel: paints('#515e37', '#5e6b3e', '#76834f'),
  huckleberry: paints('#8f4532', '#a8603a', '#9a7a45'),
}
type Hue = keyof typeof PALETTE
/** A shrub planted smaller than this never grows past the knee. */
const LOW = 0.5
/** Leaves that have not turned at all. */
const GREEN = PALETTE.holdout[1]
function hues(name: Hue, rng: () => number): [Color, Color] {
  const [one, other, last] = PALETTE[name]
  const a = one.clone().lerp(other, rng())
  const late = last.clone()
  // No two neighbours are the same colour, and a few trees run behind the rest.
  const jitter = (c: Color) =>
    c.offsetHSL((rng() - 0.5) * 0.024, (rng() - 0.5) * 0.1, (rng() - 0.5) * 0.05)
  const behind = max(0, rng() - 0.74) * 1.6
  const evergreen = name === 'hemlock' || name === 'laurel'
  if (!evergreen) {
    a.lerp(GREEN, behind * 0.7)
    late.lerp(GREEN, behind)
  }
  return [jitter(a), jitter(late)]
}

/** Trees by the place they stand, for asking who is near. */
class Neighbours {
  private readonly cells = new Map<number, Plant[]>()
  private readonly size = 12
  private cell(metres: number) {
    return Math.floor(metres / this.size)
  }
  add(plant: Plant) {
    const key = this.cell(plant.x) * 4096 + this.cell(plant.z)
    const cell = this.cells.get(key)
    if (cell) cell.push(plant)
    else this.cells.set(key, [plant])
  }
  /** Every tree within reach, with its distance. Every edit asks this some forty thousand times. */
  near(x: number, z: number, reach: number, visit: (plant: Plant, d: number) => void) {
    const right = this.cell(x + reach)
    const back = this.cell(z + reach)
    for (let i = this.cell(x - reach); i <= right; i++)
      for (let j = this.cell(z - reach); j <= back; j++) {
        const cell = this.cells.get(i * 4096 + j)
        if (!cell) continue
        for (const plant of cell) {
          const dx = plant.x - x
          const dz = plant.z - z
          const square = dx * dx + dz * dz
          if (square <= reach * reach) visit(plant, Math.sqrt(square))
        }
      }
  }
}

/**
 * How a small clearing lies to the wood round it: shut in on all sides, like the gap that a few
 * fallen trees leave, or a bay in its edge, or the strip at the back of a building that nobody
 * mows. One tree or two in a meadow make no wood.
 */
function clearing(field: Field, trees: Neighbours, x: number, z: number) {
  const sides = [0, 0, 0, 0]
  trees.near(x, z, 17, (tree) => {
    sides[(tree.x > x ? 1 : 0) + (tree.z > z ? 2 : 0)]++
  })
  if (sides.every((n) => n > 1)) return 'gap'
  const all = sides.reduce((a, b) => a + b)
  const built = (dx: number, dz: number) => field.at(x + dx, z + dz, field.site) > 0.02
  if (all > 2 && (built(7, 0) || built(-7, 0) || built(0, 7) || built(0, -7))) return 'back'
  if (all > 6) return 'bay'
  return 'meadow'
}

/** Shrubs grow as thickly in a clearing as they do this many metres from a tree. */
const THICKET = { gap: 99, bay: 6.5, back: 4, meadow: 99 }

/** Clear of the cars, which are 3.2 m wide, with room for them to lean on a curve. */
const LOADING = 2.7
/** The widest crown that leaves the trains room at this place, down to its longest bough. */
function room(field: Field, x: number, z: number) {
  return (field.at(x, z, field.rail) - LOADING) / SPREAD
}

/** Metres from the middle of a trunk to the ends of the roots that show. */
const ROOTS = 0.8
/** How the ground rises under a plant `size` metres wide. On rock steps it stands up all the same. */
function lie(field: Field, x: number, z: number, size: number): [number, number] {
  const rise = (a: number, b: number) =>
    (field.at(x + a, z + b) - field.at(x - a, z - b)) / (2 * size)
  const gx = rise(size, 0)
  const gz = rise(0, size)
  const less = min(1, 0.65 / max(0.65, hypot(gx, gz)))
  return [gx * less, gz * less]
}

/** The layout's own trees and shrubs, each fitted to its neighbours. */
function planted(field: Field, pieces: readonly Placement[]) {
  const autumn = field.layout.land === 'appalachian'
  const trees = new Neighbours()
  const plants: Plant[] = []
  for (const piece of pieces) {
    const found = woodlandKind(piece.kind, autumn)
    if (!found || found === 'outcrop' || found === 'coalpile') continue
    const species = found === 'laurel' && piece.seed % 2 ? 'rhododendron' : found
    const { x, z, seed, yaw, scale } = piece
    const rng = random(seed)
    const y = surfaceY(field, piece)
    const shrub = found === 'laurel'
    // Drifts of sugar maple on the drier ground, with red maple near water.
    const sugar = noise(x / 48 + 4, z / 48 - 7) + (y - 9) * 0.011 + (rng() - 0.5) * 0.53 > 0
    const holdout = !autumn || piece.kind === 'birch'
    const hue = hues(
      shrub
        ? // What stays low in the open is mostly huckleberry, which turns with the maples.
          autumn && scale < LOW && noise(x / 17 - 5, z / 17 + 8) > -0.2
          ? 'huckleberry'
          : 'laurel'
        : species === 'hemlock'
          ? 'hemlock'
          : holdout
            ? 'holdout'
            : species === 'maple'
              ? sugar
                ? 'sugarMaple'
                : 'redMaple'
              : (species as 'oak' | 'poplar'),
      rng,
    )
    const { radius, height } = SIZE[species]
    const plant: Plant = {
      model: FORMS[species][0],
      placed: true,
      species,
      x,
      y,
      z,
      yaw: yaw + rng() * PI * 2,
      radius: radius * scale * (0.9 + 0.1 * rng()),
      height: height * scale * (0.88 + 0.12 * rng()),
      grade: piece.lift ? [0, 0] : lie(field, x, z, shrub ? scale : ROOTS),
      hue,
      crowd: 0,
    }
    plants.push(plant)
    if (!shrub) trees.add(plant)
  }
  for (const plant of plants) {
    const { x, z, species } = plant
    const bearings: number[] = []
    let press = 0
    trees.near(x, z, 12, (other, d) => {
      if (other === plant) return
      press += (1 - d / 12) * min(1.2, other.height / plant.height)
      bearings.push(Math.atan2(-(other.z - z), other.x - x))
    })
    const free = max(0.05, room(field, x, z))
    // A small tree beside the line should never grow wider to meet a minimum size.
    // Keep it in proportion when the space is narrower than a normal crown.
    if (free < plant.radius) {
      const ratio = free / plant.radius
      plant.height *= min(0.4 + 0.6 * max(0.62, ratio), ratio * 1.6)
      plant.radius = free
    }
    if (SHRUBS.has(species)) {
      plant.crowd = 0.75 * smooth(0.3, 2, press)
      continue
    }
    plant.crowd = smooth(0.3, 1.7, press)
    // The widest open quarter round the tree, and where its middle points.
    bearings.sort((a, b) => a - b)
    let gap = bearings.length ? 0 : 2 * PI
    let toward = 0
    for (const [i, a] of bearings.entries()) {
      const b = i + 1 < bearings.length ? bearings[i + 1] : bearings[0] + 2 * PI
      if (b - a > gap) {
        gap = b - a
        toward = (a + b) / 2
      }
    }
    if (gap > 2.6) {
      plant.model = FORMS[species][1]
      // Keep a lone tree's own turn. Along an edge, fan the low branches into the opening,
      // leaving a quarter turn of light around them so successive crowns don't all line up.
      if (bearings.length) plant.yaw = toward + sin(plant.yaw) * (gap / 2 - PI / 4)
    }
  }
  return { plants, trees }
}

/**
 * What grows between and round the trees the layout names. None of it is a piece of the layout: it
 * follows the trees near it, so felling a wood takes it along, and none comes near a track, a
 * road, a building or the water. Inside a wood young trees fill the gaps, tall where the sky shows
 * between crowns, and mostly of the kind that stands beside them. Round its edge, where light
 * comes in from the side, saplings and laurel close the wood down to the ground.
 */
function understory(field: Field, trees: Neighbours) {
  const { width, depth } = field.layout
  const rng = random(4099)
  const found: Plant[] = []
  const pitch = 3.9
  for (let gz = -depth / 2 + 4; gz < depth / 2 - 4; gz += pitch) {
    for (let gx = -width / 2 + 4; gx < width / 2 - 4; gx += pitch) {
      const x = gx + (rng() - 0.5) * pitch * 0.9
      const z = gz + (rng() - 0.5) * pitch * 0.9
      const pick = rng()
      const seed = Math.floor(rng() * 1e6)
      let press = 0
      let count = 0
      let cover = -1
      let nearest = 99
      let beside: Plant | undefined
      const sides = [0, 0, 0, 0]
      trees.near(x, z, 11.5, (tree, d) => {
        press += (1 - d / 11.5) ** 2
        count++
        // A spire shades the ground round it only near its foot.
        cover = max(cover, 1 - d / (tree.radius * (tree.species === 'hemlock' ? 0.62 : 1)))
        sides[(tree.x > x ? 1 : 0) + (tree.z > z ? 2 : 0)]++
        if (d < nearest) {
          nearest = d
          beside = tree
        }
      })
      if (!beside || nearest < 2.1) continue
      // A wood that reaches the rim of the table goes on beyond it.
      const rim = min(width / 2 - Math.abs(x), depth / 2 - Math.abs(z)) < 13
      let inside = rim ? press > 0.2 : press >= 0.5 && sides.filter(Boolean).length >= 3
      const lies = inside && count > 2 ? 'gap' : clearing(field, trees, x, z)
      if (count < 3 && lies === 'meadow') continue
      inside ||= lies === 'gap'
      const open = room(field, x, z)
      const y = field.at(x, z)
      if (
        open < (inside ? 1.6 : 3) ||
        y < (inside ? 1 : 2.4) ||
        field.at(x, z, field.lane) > 0.02 ||
        field.at(x, z, field.site) > 0.02 ||
        field.at(x, z, field.portal) > 0.02 ||
        field.slope(x, z) > (inside ? 1.25 : 0.8)
      )
        continue
      const own = random(seed)
      const grade = lie(field, x, z, ROOTS)
      const by = { x, y, z, yaw: own() * PI * 2, grade, crowd: smooth(0.5, 1.7, press) }
      found.push(
        ...(inside
          ? sapling(by, beside, cover, open, pick, own)
          : mantle(field, by, beside, min(nearest, THICKET[lies]), open, pick, own)),
      )
    }
  }
  return found
}
type Spot = Pick<Plant, 'x' | 'y' | 'z' | 'yaw' | 'grade' | 'crowd'>

/** A young tree in a gap, if one stands here. */
function sapling(
  by: Spot,
  beside: Plant,
  cover: number,
  open: number,
  pick: number,
  own: () => number,
): Plant[] {
  // None stand under a crown, and a few where the sky shows between crowns.
  if (pick > mix(0.5, 0, smooth(-0.25, 0.2, cover))) return []
  const light = smooth(0.34, -0.2, cover)
  // Never over the old trees round it, which stand low where a taller one would hide the line.
  const most = max(min(9.5, beside.height * 0.85), beside.height * 0.74)
  const tall = mix(3.4, most, light * own() ** 0.6) * (0.8 + 0.4 * own())
  const { species, hue: near } = beside
  const kind = own()
  const kin = own() < 0.55
  const evergreen = kin ? species === 'hemlock' : kind < 0.2
  const grown = tall > 6.6
  const hue = hues(
    evergreen
      ? 'hemlock'
      : kind < 0.42
        ? 'holdout'
        : kind < 0.62
          ? 'redMaple'
          : kind < 0.84
            ? 'sugarMaple'
            : 'poplar',
    own,
  )
  // The young of the tree beside it turn much as it does.
  if (kin && !evergreen) for (const [i, c] of hue.entries()) c.lerp(near[i], 0.8)
  const slim = evergreen ? 0.23 : grown ? (species === 'poplar' && kin ? 0.23 : 0.35) : 0.34
  const form = evergreen ? 'hemlock' : kin && species === 'poplar' ? 'poplar' : 'maple'
  return [
    {
      ...by,
      model: evergreen || grown ? FORMS[form][1] : SAPLING,
      species: form,
      radius: min(open, tall * slim * (0.9 + 0.3 * own())),
      height: tall,
      hue,
    },
  ]
}

/** A sapling or a shrub on the sunny edge of a wood, lower the further out it stands. */
function mantle(
  field: Field,
  by: Spot,
  beside: Plant,
  nearest: number,
  open: number,
  pick: number,
  own: () => number,
): Plant[] {
  const close = smooth(9, 3.4, nearest)
  if (pick > 0.08 + 0.54 * close) return []
  const { x, z } = by
  const kind = own()
  if (kind < 0.36 || close < 0.3) {
    const size = 0.75 + 0.5 * own()
    const species = kind < 0.18 ? 'rhododendron' : 'laurel'
    return [
      {
        ...by,
        model: FORMS[species][0],
        species,
        radius: min(open, SIZE.laurel.radius * size),
        height: SIZE.laurel.height * size * (0.8 + 0.3 * own()),
        grade: lie(field, x, z, 1),
        hue: hues('laurel', own),
      },
    ]
  }
  const tall = mix(2.4, 6.4, close * own())
  const evergreen = beside.species === 'hemlock' && own() < 0.6
  const hue = hues(
    evergreen ? 'hemlock' : kind < 0.62 ? 'redMaple' : kind < 0.86 ? 'sugarMaple' : 'holdout',
    own,
  )
  return [
    {
      ...by,
      model: evergreen ? FORMS.hemlock[1] : SAPLING,
      species: evergreen ? 'hemlock' : 'maple',
      radius: min(open, tall * (evergreen ? 0.26 : 0.38) * (0.9 + 0.3 * own())),
      height: tall,
      hue,
    },
  ]
}

/** Every plant the woods draw for these pieces, in an order that never changes. */
export function planting(field: Field, pieces: readonly Placement[]): Plant[] {
  const { plants, trees } = planted(field, pieces)
  return field.layout.land === 'appalachian' ? [...plants, ...understory(field, trees)] : plants
}
