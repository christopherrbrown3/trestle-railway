import { check } from '../rail/geometry.ts'
import type { Point, RailGraph } from '../rail/index.ts'
import { GAUGES } from '../rail/types.ts'
import { villageFootprints } from '../village/index.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, cos, hypot, max, PI, sin } from '../world/math.ts'
import type { Kind, Layout, Placement, Theme } from '../world/types.ts'

export type Group = 'trees' | 'buildings' | 'details'
type Info = {
  label: string
  group: Group
  /** The tray theme. Shared kinds appear with every theme. */
  theme: Theme
  /** Offered by production builds. See src/preview.ts. */
  ready: boolean
  /** Plan half extents in metres at scale 1. */
  half: [number, number]
  height: number
  /** Least distance from the track centre line to any part of the footprint. */
  clear: number
  /** Turn to face the nearest track when placed within this distance. */
  face?: number
}
function building(
  kind: keyof typeof villageFootprints,
  label: string,
  group: Group,
  theme: Theme,
  clear: number,
  face?: number,
): Info {
  const { width, depth, height } = villageFootprints[kind]
  return { label, group, theme, ready: true, half: [width / 2, depth / 2], height, clear, face }
}
/** Editor facts for every world object. Village sizes come from the generators. */
export const SCENERY: Record<Kind, Info> = {
  pine: {
    label: 'Pine',
    group: 'trees',
    theme: 'alpine',
    ready: true,
    half: [2.2, 2.2],
    height: 16,
    clear: 2.6,
  },
  larch: {
    label: 'Larch',
    group: 'trees',
    theme: 'alpine',
    ready: true,
    half: [2.2, 2.2],
    height: 15,
    clear: 2.6,
  },
  birch: {
    label: 'Birch',
    group: 'trees',
    theme: 'alpine',
    ready: true,
    half: [2, 2],
    height: 11,
    clear: 2.6,
  },
  shrub: {
    label: 'Shrub',
    group: 'trees',
    theme: 'shared',
    ready: true,
    half: [1.2, 1.2],
    height: 1.6,
    clear: 2.3,
  },
  boulder: {
    label: 'Boulder',
    group: 'trees',
    theme: 'alpine',
    ready: true,
    half: [1.6, 1.6],
    height: 1.8,
    clear: 2.6,
  },
  station: building('station', 'Station', 'buildings', 'alpine', 2.3, 26),
  platform: building('platform', 'Platform', 'buildings', 'shared', 1.9, 20),
  chalet: building('chalet', 'Chalet', 'buildings', 'alpine', 2.6),
  church: building('church', 'Church', 'buildings', 'alpine', 2.6),
  inn: building('inn', 'Inn', 'buildings', 'alpine', 2.6),
  shed: building('shed', 'Goods shed', 'buildings', 'alpine', 2.6, 16),
  van: building('van', 'Delivery van', 'details', 'alpine', 2.4),
  bench: building('bench', 'Bench', 'details', 'shared', 2.3, 14),
  traveler: building('traveler', 'Traveller', 'details', 'shared', 2.2),
  luggage: building('luggage', 'Luggage', 'details', 'shared', 2.2),
  lamp: building('lamp', 'Lamp', 'details', 'alpine', 2.2, 14),
  fence: building('fence', 'Fence', 'details', 'shared', 2.3, 14),
  oak: {
    label: 'Oak',
    group: 'trees',
    theme: 'appalachian',
    ready: false,
    half: [6.6, 6.6],
    height: 18,
    clear: 2.6,
  },
  maple: {
    label: 'Maple',
    group: 'trees',
    theme: 'appalachian',
    ready: false,
    half: [5.3, 5.3],
    height: 15,
    clear: 2.6,
  },
  poplar: {
    label: 'Tulip poplar',
    group: 'trees',
    theme: 'appalachian',
    ready: false,
    half: [4.3, 4.3],
    height: 24,
    clear: 2.6,
  },
  laurel: {
    label: 'Laurel',
    group: 'trees',
    theme: 'appalachian',
    ready: false,
    half: [1.4, 1.4],
    height: 2.2,
    clear: 2.3,
  },
  outcrop: {
    label: 'Sandstone outcrop',
    group: 'trees',
    theme: 'appalachian',
    ready: false,
    half: [2.2, 1.6],
    height: 2.4,
    clear: 2.6,
  },
  coalpile: {
    label: 'Coal pile',
    group: 'details',
    theme: 'appalachian',
    ready: false,
    half: [2.5, 2],
    height: 1.6,
    clear: 2.3,
  },
  depot: {
    ...building('depot', 'Brick station', 'buildings', 'appalachian', 1.75, 26),
    ready: false,
  },
  tipple: {
    ...building('tipple', 'Coal tipple', 'buildings', 'appalachian', 2.6, 20),
    ready: false,
  },
  camphouse: {
    ...building('camphouse', 'Company house', 'buildings', 'appalachian', 2.6),
    ready: false,
  },
  store: {
    ...building('store', 'Company store', 'buildings', 'appalachian', 2.6),
    ready: false,
  },
  chapel: {
    ...building('chapel', 'Clapboard church', 'buildings', 'appalachian', 2.6),
    ready: false,
  },
  tank: {
    ...building('tank', 'Water tank', 'details', 'appalachian', 2.6, 14),
    ready: false,
  },
  signal: {
    ...building('signal', 'Signal', 'details', 'appalachian', 2.6, 14),
    ready: false,
  },
  mailcart: {
    ...building('mailcart', 'Mail cart', 'details', 'appalachian', 2.2),
    ready: false,
  },
  crossbuck: {
    ...building('crossbuck', 'Crossing sign', 'details', 'appalachian', 2.6),
    ready: false,
  },
}
export const RAIL_TOP = 0.51
const PLATFORM_TOP = 0.4

export function isTree(kind: Kind) {
  return SCENERY[kind].group === 'trees'
}

/** Plan corners at ground level, in order around the footprint. */
export function footprint(piece: Pick<Placement, 'kind' | 'x' | 'z' | 'yaw' | 'scale'>): Point[] {
  const [w, d] = SCENERY[piece.kind].half
  const c = cos(piece.yaw),
    s = sin(piece.yaw)
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]) => {
    const lx = u * w * piece.scale,
      lz = v * d * piece.scale
    // Local +X runs along (cos, -sin) and local +Z along (sin, cos), as in the world generators.
    return { x: piece.x + lx * c + lz * s, y: 0, z: piece.z - lx * s + lz * c }
  })
}

/** Whether a plan point lies inside the footprint, grown by `margin` metres. */
export function covers(piece: Placement, x: number, z: number, margin = 0) {
  const [w, d] = SCENERY[piece.kind].half
  const dx = x - piece.x,
    dz = z - piece.z
  const c = cos(piece.yaw),
    s = sin(piece.yaw)
  return (
    abs(c * dx - s * dz) <= w * piece.scale + margin &&
    abs(s * dx + c * dz) <= d * piece.scale + margin
  )
}

/** Turn so the long side runs along the nearest track and the front faces it. */
export function faceTrack(graph: RailGraph, x: number, z: number, reach: number) {
  if (!graph.network.tracks.length) return
  const hit = graph.nearest({ x, y: 0, z }, true)
  if (!hit || hit.distance > reach) return
  const t = hit.tangent
  let yaw = Math.atan2(-t.z, t.x)
  if (sin(yaw) * (hit.position.x - x) + cos(yaw) * (hit.position.z - z) < 0) yaw += PI
  return normal(yaw)
}
export function normal(yaw: number) {
  return Math.atan2(sin(yaw), cos(yaw))
}

/** Props dropped onto a platform stand on its paving. Platforms sit at rail height. */
export function restingLift(
  layout: Layout,
  kind: Kind,
  x: number,
  z: number,
  field: Field,
  ignore?: string,
) {
  if (kind === 'platform') return RAIL_TOP
  if (kind === 'station') return field.at(x, z, field.rail) < 13.9 ? RAIL_TOP + PLATFORM_TOP : 0
  if (SCENERY[kind].group !== 'details' || kind === 'van') return 0
  const base = layout.pieces.find(
    (p) => p.kind === 'platform' && p.id !== ignore && covers(p, x, z, -0.2),
  )
  return base ? base.lift + PLATFORM_TOP : 0
}

function freeId(layout: Layout, prefix: string) {
  const used = new Set(layout.pieces.map((p) => p.id))
  let n = layout.pieces.length + 1
  while (used.has(`${prefix}-${n}`)) n++
  return `${prefix}-${n}`
}

/** Readable reason a piece cannot stand here, or nothing. Uses the live 1 m field. */
export function siteProblem(layout: Layout, field: Field, piece: Placement) {
  const info = SCENERY[piece.kind]
  const profile = GAUGES[layout.gauge ?? 'metre']
  // A platform or the depot's integral platform reaches the train. Elsewhere
  // keep the larger of the rolling clearance and the piece's own setback.
  const clear =
    piece.kind === 'platform' || piece.kind === 'depot'
      ? profile.platform
      : max(profile.clear, info.clear)
  const corners = footprint(piece)
  const hw = layout.width / 2,
    hd = layout.depth / 2
  if (corners.some((p) => abs(p.x) > hw - 0.5 || abs(p.z) > hd - 0.5)) return 'Keep it on the board.'
  // Sample the footprint on a grid no coarser than one metre.
  const [w, d] = info.half
  const nu = Math.ceil((2 * w * piece.scale) / 1) + 1,
    nv = Math.ceil((2 * d * piece.scale) / 1) + 1
  const c = cos(piece.yaw),
    s = sin(piece.yaw)
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const lx = (i / max(1, nu - 1) - 0.5) * 2 * w * piece.scale,
        lz = (j / max(1, nv - 1) - 0.5) * 2 * d * piece.scale
      const x = piece.x + lx * c + lz * s,
        z = piece.z - lx * s + lz * c
      // Tree crowns overhang. Only the trunk and lower branches need clearance.
      const reach = isTree(piece.kind) ? hypot(lx, lz) * 0.6 : 0
      // Allow for roundoff at an exact edge, e.g. Lichtensee's 2.2 m platform.
      if (field.at(x, z, field.rail) + reach < clear - 1e-6)
        return info.group === 'buildings'
          ? 'Keep buildings clear of the track.'
          : 'Too close to the track.'
    }
  }
}

export type NewPiece = {
  kind: Kind
  x: number
  z: number
  yaw?: number
  scale?: number
  seed?: number
}

/** Add one object, turned to face a nearby line where that makes sense. Throws RangeError. */
export function placePiece(
  layout: Layout,
  field: Field,
  graph: RailGraph,
  spec: NewPiece,
): Placement {
  const info = SCENERY[spec.kind]
  check(info, 'Choose something to place.')
  check([spec.x, spec.z].every(Number.isFinite), 'Pick a point on the board.')
  const yaw = spec.yaw ?? (info.face ? faceTrack(graph, spec.x, spec.z, info.face) : undefined) ?? 0
  const id = freeId(layout, isTree(spec.kind) ? 'plant' : 'piece')
  const piece: Placement = {
    id,
    kind: spec.kind,
    x: round(spec.x),
    z: round(spec.z),
    yaw: round(normal(yaw), 1000),
    scale: round(clamp(spec.scale ?? 1, 0.05, 8)),
    lift: round(restingLift(layout, spec.kind, spec.x, spec.z, field)),
    seed: spec.seed ?? seedFor(id, spec.x, spec.z),
  }
  const problem = siteProblem(layout, field, piece)
  check(!problem, problem ?? '')
  layout.pieces.push(piece)
  return piece
}

export type PieceChange = Partial<Pick<Placement, 'x' | 'z' | 'yaw' | 'scale' | 'lift'>>

/** Move, turn, resize or lift one object. A moved prop settles onto a platform underneath. */
export function changePiece(layout: Layout, field: Field, id: string, change: PieceChange) {
  const piece = pieceOf(layout, id)
  const moved = change.x !== undefined || change.z !== undefined
  const next: Placement = {
    ...piece,
    ...change,
  }
  next.x = round(next.x)
  next.z = round(next.z)
  next.yaw = round(normal(next.yaw), 1000)
  check(next.scale >= 0.25 && next.scale <= 4, 'Choose a size from a quarter to four times.')
  next.scale = round(next.scale)
  check(abs(next.lift) <= 40, 'Lift it no more than 40 m.')
  if (moved && change.lift === undefined) {
    const before = restingLift(layout, piece.kind, piece.x, piece.z, field, id)
    const after = restingLift(layout, piece.kind, next.x, next.z, field, id)
    next.lift = piece.lift - before + after
  }
  next.lift = round(next.lift)
  const problem = siteProblem(layout, field, next)
  check(!problem, problem ?? '')
  Object.assign(piece, next)
  return piece
}

export function duplicatePiece(layout: Layout, field: Field, id: string) {
  const piece = pieceOf(layout, id)
  const [w, d] = SCENERY[piece.kind].half
  // Repeat along the long side, as with fences, platforms and rows of houses.
  const along = w >= d
  const step = (along ? 2 * w : 2 * d) * piece.scale + (isTree(piece.kind) ? 1.5 : 0.02)
  const c = cos(piece.yaw),
    s = sin(piece.yaw)
  const dir = along ? { x: c, z: -s } : { x: s, z: c }
  for (const sign of [1, -1]) {
    const copy: Placement = {
      ...piece,
      id: freeId(layout, isTree(piece.kind) ? 'plant' : 'piece'),
      x: round(piece.x + dir.x * step * sign),
      z: round(piece.z + dir.z * step * sign),
    }
    copy.seed = seedFor(copy.id, copy.x, copy.z)
    const taken = layout.pieces.some(
      (p) => p.kind === piece.kind && hypot(p.x - copy.x, p.z - copy.z) < 0.3,
    )
    if (!taken && !siteProblem(layout, field, copy)) {
      layout.pieces.push(copy)
      return copy
    }
  }
  throw new RangeError('There is no room for a copy beside it.')
}

export function removePiece(layout: Layout, id: string) {
  pieceOf(layout, id)
  layout.pieces = layout.pieces.filter((p) => p.id !== id)
}

export function pieceOf(layout: Layout, id: string) {
  const piece = layout.pieces.find((p) => p.id === id)
  check(piece, 'That object has changed. Pick it again.')
  return piece
}

function round(n: number, k = 100) {
  return Math.round(n * k) / k
}
function seedFor(id: string, x: number, z: number) {
  let h = 2166136261
  for (const ch of `${id}:${x}:${z}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  return (h >>> 0) % 1000000
}
