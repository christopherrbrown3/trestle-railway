import { type Point, type RailGraph, trainPoses } from '../rail/index.ts'
import type { Field } from '../world/field.ts'
import { surfaceY } from '../world/field.ts'
import { hypot, max, min } from '../world/math.ts'
import type { Layout } from '../world/types.ts'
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
