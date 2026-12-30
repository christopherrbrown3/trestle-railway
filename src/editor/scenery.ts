import { check } from '../rail/geometry.ts'
import { type Hit, type Point, RailGraph } from '../rail/index.ts'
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
  /** Centre the loading opening on a nearby ground track. */
  straddle?: boolean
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
    ready: true,
    half: [6.6, 6.6],
    height: 18,
    clear: 2.6,
  },
  maple: {
    label: 'Maple',
    group: 'trees',
    theme: 'appalachian',
    ready: true,
    half: [5.3, 5.3],
    height: 15,
    clear: 2.6,
  },
  poplar: {
    label: 'Tulip poplar',
    group: 'trees',
    theme: 'appalachian',
    ready: true,
    half: [4.3, 4.3],
    height: 24,
    clear: 2.6,
  },
  laurel: {
    label: 'Laurel',
    group: 'trees',
    theme: 'appalachian',
    ready: true,
    half: [1.4, 1.4],
    height: 2.2,
    clear: 2.3,
  },
  outcrop: {
    label: 'Sandstone outcrop',
    group: 'trees',
    theme: 'appalachian',
    ready: true,
    half: [2.2, 1.6],
    height: 2.4,
    clear: 2.6,
  },
  coalpile: {
    label: 'Coal pile',
    group: 'details',
    theme: 'appalachian',
    ready: true,
    half: [2.5, 2],
    height: 1.6,
    clear: 2.3,
  },
  depot: {
    ...building('depot', 'Brick station', 'buildings', 'appalachian', 1.75, 26),
    ready: true,
  },
  tipple: {
    ...building('tipple', 'Coal tipple', 'buildings', 'appalachian', 2.6, 20),
    straddle: true,
    ready: true,
  },
  camphouse: {
    ...building('camphouse', 'Company house', 'buildings', 'appalachian', 2.6),
    ready: true,
  },
  store: {
    ...building('store', 'Company store', 'buildings', 'appalachian', 2.6),
    ready: true,
  },
  chapel: {
    ...building('chapel', 'Clapboard church', 'buildings', 'appalachian', 2.6),
    ready: true,
  },
  tank: {
    ...building('tank', 'Water tank', 'details', 'appalachian', 2.6, 14),
    ready: true,
  },
  signal: {
    ...building('signal', 'Signal', 'details', 'appalachian', 2.6, 14),
    ready: true,
  },
  mailcart: {
    ...building('mailcart', 'Mail cart', 'details', 'appalachian', 2.2),
    ready: true,
  },
  crossbuck: {
    ...building('crossbuck', 'Crossing sign', 'details', 'appalachian', 2.6),
    ready: true,
  },
}
export const RAIL_TOP = 0.51
const PLATFORM_TOP = 0.4

export function isTree(kind: Kind) {
  return SCENERY[kind].group === 'trees'
}

/** Plan corners at ground level, in order around the footprint. */
export function footprint(
  piece: Pick<Placement, 'kind' | 'x' | 'z' | 'yaw' | 'scale'>,
  [w, d] = SCENERY[piece.kind].half,
): Point[] {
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
  return facing(hit, x, z)
}
function facing(hit: Hit, x: number, z: number) {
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
  if (kind === 'depot') {
    // A depot rests on its paving only where the line can dock it: the same
    // reach the automatic platform snap uses. Beyond it the depot can never
    // dock, so it rests on the ground instead of floating above it.
    const hit = alignment(field).nearest({ x, y: 0, z }, true)
    return hit && hit.distance <= (SCENERY.depot.face ?? 0) ? RAIL_TOP + PLATFORM_TOP : 0
  }
  if (kind === 'tipple') return field.at(x, z, field.rail) < 13.9 ? RAIL_TOP : 0
  if (kind === 'station') return field.at(x, z, field.rail) < 13.9 ? RAIL_TOP + PLATFORM_TOP : 0
  if (SCENERY[kind].group !== 'details' || kind === 'van') return 0
  for (const p of layout.pieces) {
    if (p.id === ignore) continue
    if (p.kind === 'platform' && covers(p, x, z, -0.2)) return p.lift + PLATFORM_TOP
    if (p.kind === 'depot' && covers(p, x, z, -0.2)) {
      const front = sin(p.yaw) * (x - p.x) + cos(p.yaw) * (z - p.z)
      if (front > 3.8 * p.scale) return p.lift
    }
  }
  return 0
}

function freeId(layout: Layout, prefix: string) {
  const used = new Set(layout.pieces.map((p) => p.id))
  let n = layout.pieces.length + 1
  while (used.has(`${prefix}-${n}`)) n++
  return `${prefix}-${n}`
}

// Moving, copying and previewing scenery have a field but no compiled graph.
// Compile once per field, never on every pointer event.
const alignments = new WeakMap<Field, RailGraph>()
function alignment(field: Field) {
  let graph = alignments.get(field)
  if (!graph) {
    graph = new RailGraph(field.layout.network)
    alignments.set(field, graph)
  }
  return graph
}

// There is no siding flag in the network. A loading road is a ground track
// with a level stretch through the whole plant. The conveyor faces the user.
function siding(graph: RailGraph, p: Placement, reach: number) {
  let best: Hit | undefined
  for (const track of graph.network.tracks) {
    if (track.structure !== 'ground') continue
    const hit = graph.nearestOnTrack(track.id, { x: p.x, y: 0, z: p.z }, true)
    if (hit.distance <= reach && (!best || hit.distance < best.distance)) best = hit
  }
  return best
}

function straddle(piece: Placement, hit: Hit) {
  const { position, tangent } = hit
  const yaw = Math.atan2(-tangent.z, tangent.x)
  const side = sin(yaw) * (piece.x - position.x) + cos(yaw) * (piece.z - position.z)
  // Do not quantise a snapped centre or heading on skew alignments.
  piece.x = position.x
  piece.z = position.z
  piece.yaw = normal(yaw + (side < -0.001 ? PI : 0))
  piece.lift = RAIL_TOP
}

/** Snap a proposed site before checking it so the preview and commit show the same footprint. */
export function siteProblem(layout: Layout, field: Field, piece: Placement, autoFace = true) {
  const info = SCENERY[piece.kind]
  const profile = GAUGES[layout.gauge ?? 'metre']
  // A platform or the depot's integral platform reaches the train. Elsewhere
  // keep the larger of the rolling clearance and the piece's own setback.
  const clear =
    piece.kind === 'platform' || piece.kind === 'depot'
      ? profile.platform
      : max(profile.clear, info.clear)
  // A house needs room for its walls. Its yard is left out where it does not fit.
  const [half, d] = info.half
  const w = piece.kind === 'camphouse' ? villageFootprints.camphouse.walls / 2 : half
  // Only a new, track-facing depot docks its platform automatically. Preserve
  // saved positions and the player's explicit rotations and subsequent edits.
  if (piece.kind === 'depot' && autoFace && !layout.pieces.some((p) => p.id === piece.id)) {
    const hit = alignment(field).nearest({ x: piece.x, y: 0, z: piece.z }, true)
    if (hit && hit.distance <= (info.face ?? 0)) {
      const yaw = facing(hit, piece.x, piece.z)
      if (abs(normal(piece.yaw - yaw)) < 0.001) {
        const offset = d * piece.scale + profile.platform
        piece.yaw = yaw
        piece.x = hit.position.x - sin(yaw) * offset
        piece.z = hit.position.z - cos(yaw) * offset
      }
    }
  }
  let opening = 0
  if (info.straddle) {
    const graph = alignment(field)
    const hit = siding(graph, piece, info.face ?? 0)
    if (hit) {
      const { track, s } = hit.cursor
      const span = graph.span(track)
      const length = w * piece.scale
      if (piece.scale < 1) return 'Keep the tipple full size for train clearance.'
      if (s < length || s + length > span.length) return 'Leave room along the siding for the tipple.'
      for (let j = -2; j <= 2; j++) {
        const here = span.sample(s + (j * length) / 2, 1)
        if (abs(here.position.y - hit.position.y) > 0.04)
          return 'Choose a level siding for the tipple.'
      }
      if (layout.pieces.includes(piece)) {
        if (hit.distance > 0.01 || piece.lift < RAIL_TOP) return 'Centre the tipple on the siding.'
      } else straddle(piece, hit)
      // The innermost face of B6's concrete feet is at 2.990 m. Sample
      // slightly inside that edge, then all the way out to the perimeter.
      opening = 2.9 * piece.scale
    }
  }
  const corners = footprint(piece, [w, d])
  const hw = layout.width / 2,
    hd = layout.depth / 2
  if (corners.some((p) => abs(p.x) > hw - 0.5 || abs(p.z) > hd - 0.5)) return 'Keep it on the board.'
  // Sample the footprint on a grid no coarser than one metre.
  const nu = Math.ceil(2 * w * piece.scale)
  const depth = d * piece.scale
  const rows: number[] = []
  if (opening) {
    const n = Math.ceil(depth - opening)
    for (let j = 0; j <= n; j++) {
      const offset = opening + ((depth - opening) * j) / n
      rows.push(-offset, offset)
    }
  } else {
    const n = Math.ceil(2 * depth)
    for (let j = 0; j <= n; j++) rows.push((j / n - 0.5) * 2 * depth)
  }
  const c = cos(piece.yaw),
    s = sin(piece.yaw)
  for (let i = 0; i <= nu; i++) {
    const lx = (i / nu - 0.5) * 2 * w * piece.scale
    for (const lz of rows) {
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
  if (info.straddle || spec.kind === 'depot') alignments.set(field, graph)
  const problem = siteProblem(layout, field, piece, spec.yaw === undefined)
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
