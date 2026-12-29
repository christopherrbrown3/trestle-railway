import { type Point, type RailGraph, STOCK, trainPoses, type VehiclePose } from '../rail/index.ts'
import type { Field } from '../world/field.ts'
import { surfaceY } from '../world/field.ts'
import { hypot, max, min } from '../world/math.ts'
import type { Layout, Placement } from '../world/types.ts'
import { footprint, isTree, SCENERY } from './scenery.ts'

export type Screen = { x: number; y: number; visible: boolean }
export type Project = (p: Point) => Screen
export type Target =
  | { kind: 'train'; id: string }
  | { kind: 'node'; id: string }
  | { kind: 'track'; id: string; s: number }
  | { kind: 'piece'; id: string }

/** Centre-line samples no more than `step` metres apart, including both ends. */
export function polyline(graph: RailGraph, id: string, step = 2) {
  const length = graph.length(id)
  const n = max(1, Math.ceil(length / step))
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = (i * length) / n
    return { s, point: graph.sample({ track: id, s, dir: 1 }).position }
  })
}

function segment(px: number, py: number, a: Screen, b: Screen) {
  const dx = b.x - a.x,
    dy = b.y - a.y
  const n = dx * dx + dy * dy
  const t = n ? Math.max(0, Math.min(1, ((px - a.x) * dx + (py - a.y) * dy) / n)) : 0
  return { d: hypot(px - a.x - dx * t, py - a.y - dy * t), t }
}

function inside(px: number, py: number, poly: Screen[]) {
  let hit = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i],
      b = poly[j]
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) hit = !hit
  }
  return hit
}

/** Rails to roof, high enough for every vehicle body. */
const ROOF = 3.4

/**
 * The point at the centre of a vehicle's length. The pose sits on its bogies, whose
 * midpoint is the model origin, and the origin sits `offset` ahead of the length
 * centre, so the centre lies `offset` behind it along the chord.
 */
export function lengthCentre(pose: VehiclePose): Point {
  const { offset = 0 } = STOCK[pose.vehicle]
  const { position, tangent } = pose
  return {
    x: position.x - tangent.x * offset,
    y: position.y - tangent.y * offset,
    z: position.z - tangent.z * offset,
  }
}

/**
 * The train under a tap in the running scene, which shows trains from the side as well as
 * from above. Each vehicle is the screen outline of its length from the rails to the roof,
 * so a tap on the bodywork counts as well as one on the track beneath.
 */
export function trainAt(
  layout: Layout,
  graph: RailGraph,
  project: Project,
  x: number,
  y: number,
  reach = 20,
) {
  let best: string | undefined
  let near = reach
  for (const train of layout.trains)
    for (const pose of trainPoses(graph, train)) {
      // The poses sit on the bogies. The body overhangs them at both ends, about
      // the length centre, which the origin sits `offset` ahead of.
      const { length } = STOCK[pose.vehicle]
      const c = lengthCentre(pose)
      const f = pose.front.position,
        r = pose.rear.position
      const run = hypot(f.x - r.x, f.y - r.y, f.z - r.z) || 1
      const end = (along: number, lift: number) => ({
        x: c.x + ((f.x - r.x) * along) / run,
        y: c.y + ((f.y - r.y) * along) / run + lift,
        z: c.z + ((f.z - r.z) * along) / run,
      })
      const outline = [
        end(length / 2, 0),
        end(-length / 2, 0),
        end(-length / 2, ROOF),
        end(length / 2, ROOF),
      ].map(project)
      if (!outline.every((p) => p.visible)) continue
      const d = inside(x, y, outline)
        ? 0
        : min(...outline.map((p, i) => segment(x, y, p, outline[(i + 1) % 4]).d))
      if (d < near) {
        near = d
        best = train.id
      }
    }
  return best
}

export type Pickable = { trains?: boolean; nodes?: boolean; tracks?: boolean; pieces?: boolean }

/**
 * Screen-space picking, so a bridge deck high above the ground is picked where it
 * appears. Priority runs trains, joints, buildings, track, then trees and props.
 */
export function pickAt(
  layout: Layout,
  graph: RailGraph,
  field: Field,
  project: Project,
  x: number,
  y: number,
  reach = 22,
  only: Pickable = { trains: true, nodes: true, tracks: true, pieces: true },
): Target | undefined {
  if (only.trains) {
    let best: Target | undefined
    let near = reach
    for (const train of layout.trains) {
      for (const pose of trainPoses(graph, train)) {
        const a = project(pose.front.position),
          b = project(pose.rear.position)
        if (!a.visible || !b.visible) continue
        const { d } = segment(x, y, a, b)
        if (d < near) {
          near = d
          best = { kind: 'train', id: train.id }
        }
      }
    }
    if (best) return best
  }
  if (only.nodes) {
    let best: Target | undefined
    let near = min(reach, 16)
    for (const node of layout.network.nodes) {
      const p = project(node)
      const d = hypot(p.x - x, p.y - y)
      if (p.visible && d < near) {
        near = d
        best = { kind: 'node', id: node.id }
      }
    }
    if (best) return best
  }
  let building: Target | undefined
  let small: Target | undefined
  let smallDistance = reach
  if (only.pieces) {
    for (let i = layout.pieces.length - 1; i >= 0; i--) {
      const piece = layout.pieces[i]
      const ground = surfaceY(field, piece)
      const c = project({ x: piece.x, y: ground, z: piece.z })
      if (!c.visible) continue
      if (SCENERY[piece.kind].group === 'buildings') {
        if (building) continue
        const top = ground + SCENERY[piece.kind].height * piece.scale * 0.5
        const corners = footprint(piece)
        const base = corners.map((p) => project({ ...p, y: ground }))
        const roof = corners.map((p) => project({ ...p, y: top }))
        if (inside(x, y, base) || inside(x, y, roof)) building = { kind: 'piece', id: piece.id }
      } else {
        const tall = isTree(piece.kind) ? SCENERY[piece.kind].height * piece.scale * 0.4 : 0.6
        const t = project({ x: piece.x, y: ground + tall, z: piece.z })
        const d = min(hypot(c.x - x, c.y - y), segment(x, y, c, t).d)
        if (d < smallDistance) {
          smallDistance = d
          small = { kind: 'piece', id: piece.id }
        }
      }
    }
    if (building) return building
  }
  if (only.tracks) {
    let best: Target | undefined
    let near = reach
    for (const track of layout.network.tracks) {
      const line = polyline(graph, track.id)
      let prev = project(line[0].point)
      for (let i = 1; i < line.length; i++) {
        const next = project(line[i].point)
        if (prev.visible && next.visible) {
          const { d, t } = segment(x, y, prev, next)
          if (d < near) {
            near = d
            best = { kind: 'track', id: track.id, s: line[i - 1].s + (line[i].s - line[i - 1].s) * t }
          }
        }
        prev = next
      }
    }
    if (best) return best
  }
  return small
}

/**
 * The piece drawn under a tap or cursor. A tree counts by the outline of its crown, narrowing to the
 * top, so another can be planted close beside it. Anything else counts by its whole wire box. Of several, the one standing nearest the viewer. `reach` widens the box for a
 * finger, and `counts` can leave pieces out.
 */
export function pieceAt(
  layout: Layout,
  field: Field,
  project: Project,
  x: number,
  y: number,
  reach = 0,
  counts: (piece: Placement) => boolean = () => true,
): Target | undefined {
  let best: Target | undefined
  let front = -Infinity
  for (const piece of layout.pieces) {
    const ground = surfaceY(field, piece)
    const info = SCENERY[piece.kind]
    const foot = project({ x: piece.x, y: ground, z: piece.z })
    if (!foot.visible || foot.y <= front || !counts(piece)) continue
    // Most of a wood is nowhere near the tap. A box is never wider on the screen than its size here.
    const top = project({ x: piece.x, y: ground + info.height * piece.scale, z: piece.z })
    const side = project({ x: piece.x + 1, y: ground, z: piece.z })
    const deep = project({ x: piece.x, y: ground, z: piece.z + 1 })
    const metre = max(
      hypot(side.x - foot.x, side.y - foot.y),
      hypot(deep.x - foot.x, deep.y - foot.y),
    )
    const wide = piece.scale * metre
    const { d, t } = segment(x, y, foot, top)
    if (isTree(piece.kind)) {
      if (d > max(...info.half) * wide * (1 - 0.8 * t) + reach) continue
    } else if (d > hypot(...info.half) * wide * 2 + reach + 4) continue
    else if (!boxed(piece, ground, project, x, y, reach)) continue
    front = foot.y
    best = { kind: 'piece', id: piece.id }
  }
  return best
}

/** Whether a point on the screen is on a piece's wire box, or within `reach` pixels of it. */
function boxed(
  piece: Placement,
  ground: number,
  project: Project,
  x: number,
  y: number,
  reach: number,
) {
  const top = ground + SCENERY[piece.kind].height * piece.scale
  const base = footprint(piece).map((p) => project({ ...p, y: ground }))
  const roof = footprint(piece).map((p) => project({ ...p, y: top }))
  if (![...base, ...roof].every((p) => p.visible)) return false
  const sides = base.map((p, i) => [p, base[(i + 1) % 4], roof[(i + 1) % 4], roof[i]])
  return [base, roof, ...sides].some(
    (face) =>
      inside(x, y, face) || face.some((p, i) => segment(x, y, p, face[(i + 1) % 4]).d < reach),
  )
}

/**
 * Whether a press lands on one given object, whatever else is drawn there. Something on the
 * board counts over its whole wire box, from the ground to its top, and `reach` pixels around it,
 * so a tree is held by its crown as well as by its trunk.
 */
export function holds(
  layout: Layout,
  graph: RailGraph,
  field: Field,
  project: Project,
  x: number,
  y: number,
  target: Target,
  reach = 22,
): boolean {
  const own = <T extends { id: string }>(items: T[]) => items.filter((i) => i.id === target.id)
  if (target.kind !== 'piece') {
    const { network } = layout
    const alone = {
      ...layout,
      trains: own(layout.trains),
      network: { ...network, nodes: own(network.nodes), tracks: own(network.tracks) },
    }
    const only = { [`${target.kind}s`]: true }
    return !!pickAt(alone, graph, field, project, x, y, reach, only)
  }
  const [piece] = own(layout.pieces)
  return !!piece && boxed(piece, surfaceY(field, piece), project, x, y, reach)
}
