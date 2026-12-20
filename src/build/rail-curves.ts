import { check, checkPoint, lerp, type Span, subtract } from '../rail/geometry.ts'
import type { GaugeProfile, Point, RailGraph, RailNode, Structure, Track } from '../rail/index.ts'

export type RailOptions = {
  curve?: boolean
  /** Signed metres to the right of the chord midpoint. */
  bow?: number
  /** An absolute point the curve must pass through, including its elevation. */
  through?: Point
  structure?: Structure
}

export const horizontal = (p: Point) => Math.hypot(p.x, p.z)
export const offset = (p: Point, d: Point, factor = 1): Point => ({
  x: p.x + d.x * factor,
  y: p.y + d.y * factor,
  z: p.z + d.z * factor,
})
export const cross = (a: Point, b: Point) => a.x * b.z - a.z * b.x
const dot = (a: Point, b: Point) => a.x * b.x + a.z * b.z

/** The adjacent leg whose tangent best continues along the requested chord. */
function join(graph: RailGraph, node: string, omit: string, chord: Point, start: boolean) {
  let best: Point | undefined
  let alignment = -1e-8
  for (const track of graph.network.tracks) {
    if (track.id === omit || (track.a !== node && track.b !== node)) continue
    const atA = track.a === node
    const tangent = graph.sample({
      track: track.id,
      s: atA ? 0 : graph.length(track.id),
      dir: atA === start ? -1 : 1,
    }).tangent
    const length = horizontal(tangent)
    if (length < 0.01) continue
    const score = dot(chord, tangent) / length
    if (score > alignment) {
      alignment = score
      best = { x: tangent.x / length, y: tangent.y / length, z: tangent.z / length }
    }
  }
  return best
}

/** Fit circular tangents when extending a line. Explicit freehand points take
 * precedence when both tangents cannot be satisfied by a single cubic. */
export function shape(
  graph: RailGraph,
  track: Track,
  a: RailNode,
  b: RailNode,
  options: RailOptions,
) {
  const delta = subtract(b, a)
  const length = horizontal(delta)
  check(length >= 0.05, 'Pick two different points at least 5 cm apart on the board.')
  const chord = { x: delta.x / length, y: delta.y / length, z: delta.z / length }
  delete track.c1
  delete track.c2
  if (!options.curve && options.through === undefined && options.bow === undefined) return
  const start = join(graph, a.id, track.id, chord, true)
  const end = join(graph, b.id, track.id, chord, false)
  if (!options.through && options.bow === undefined && (start || end)) {
    const reflect = (p: Point): Point => ({
      x: 2 * dot(p, chord) * chord.x - p.x,
      y: chord.y,
      z: 2 * dot(p, chord) * chord.z - p.z,
    })
    const f = start ?? (end ? reflect(end) : chord)
    const g = end ?? reflect(f)
    const handle = (v: Point) => (2 * length) / (3 * (1 + dot(v, chord)))
    track.c1 = offset(a, f, handle(f))
    track.c2 = offset(b, g, -handle(g))
    return
  }

  const bow = options.bow ?? length / 6
  check(Number.isFinite(bow), 'Choose a finite curve offset.')
  const through = options.through ?? offset(lerp(a, b, 0.5), { x: -chord.z, y: 0, z: chord.x }, bow)
  checkPoint(through)
  const t = Math.max(0.08, Math.min(0.92, dot(subtract(through, a), chord) / length))
  const u = 1 - t
  // With linear handles the midpoint residual is shared in the ratio u:t.
  const shift = subtract(through, lerp(a, b, t))
  track.c1 = offset(lerp(a, b, 1 / 3), shift, 1 / (3 * u * t))
  track.c2 = offset(lerp(a, b, 2 / 3), shift, 1 / (3 * u * t))
  if (start && end) {
    const det = cross(start, end)
    if (Math.abs(det) > 1e-5) {
      const residual = subtract(through, lerp(a, b, t * t * (3 - 2 * t)))
      const f = cross(residual, end) / (3 * u * u * t * det)
      const g = cross(residual, start) / (3 * t * t * u * det)
      if (f > 0.01 && g > 0.01 && Math.max(f, g) < length) {
        track.c1 = { ...offset(a, start, f), y: track.c1.y }
        track.c2 = { ...offset(b, end, -g), y: track.c2.y }
      }
    }
  }
}

export type Cubic = [Point, Point, Point, Point]

export function cubic(span: Span): Cubic {
  const { a, b, track } = span
  return [a, track.c1 ?? lerp(a, b, 1 / 3), track.c2 ?? lerp(a, b, 2 / 3), b]
}

export function evaluate([a, p, q, b]: Cubic, t: number) {
  const left = lerp(lerp(a, p, t), lerp(p, q, t), t)
  const right = lerp(lerp(p, q, t), lerp(q, b, t), t)
  const velocity = subtract(right, left)
  return { point: lerp(left, right, t), velocity: offset(velocity, velocity, 2) }
}

/** A short polyline for the pointer overlay. The slope is the steepest
 * absolute grade sampled along the span, expressed as a percentage. */
export function measureRail(span: Span, warnings: Set<string>, profile: GaugeProfile) {
  const curve = cubic(span)
  const count = Math.max(16, Math.min(256, Math.ceil(span.length / 1.5)))
  const points: Point[] = []
  let grade = 0
  let radius = Infinity
  for (let i = 0; i <= count; i++) {
    const t = i / count
    const { point, velocity: v } = evaluate(curve, t)
    points.push(point)
    const speed = horizontal(v)
    if (speed < 1e-7) continue
    grade = Math.max(grade, (100 * Math.abs(v.y)) / speed)
    const first = lerp(curve[0], curve[1], t)
    const middle = lerp(curve[1], curve[2], t)
    const last = lerp(curve[2], curve[3], t)
    const acceleration = subtract(subtract(last, middle), subtract(middle, first))
    radius = Math.min(radius, speed ** 3 / (6 * Math.abs(cross(v, acceleration))))
  }
  if (grade > 8) warnings.add('Steep grade. Give the climb more length for a gentler slope.')
  if (radius < profile.tightCurve)
    warnings.add(
      `Tight bend. Long coaches may overhang on curves below ${profile.tightCurve} m radius.`,
    )
  return { points, length: span.length, grade }
}
