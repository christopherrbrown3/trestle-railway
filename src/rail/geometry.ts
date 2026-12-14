import type { Cursor, Point, Track } from './types.ts'

export type Sample = { position: Point; tangent: Point }
export type Hit = Sample & { cursor: Cursor; distance: number }

export const EPS = 1e-8

export function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new RangeError(message)
}

export function checkPoint(p: Point) {
  check(p && [p.x, p.y, p.z].every((v) => Number.isFinite(v) && Math.abs(v) <= 1e6), 'Invalid point')
}

export function subtract(a: Point, b: Point): Point {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z }
}

export function lerp(a: Point, b: Point, t: number): Point {
  return {
    x: (1 - t) * a.x + t * b.x,
    y: (1 - t) * a.y + t * b.y,
    z: (1 - t) * a.z + t * b.z,
  }
}

export function dot(a: Point, b: Point) {
  return a.x * b.x + a.y * b.y + a.z * b.z
}

export function unit(p: Point, sign = 1): Point {
  const length = Math.sqrt(dot(p, p))
  check(length > 0, 'Undefined direction')
  const k = sign / length
  return { x: k * p.x, y: k * p.y, z: k * p.z }
}

// Isolate the sign-changing roots on (0, 1). Each derivative partitions the
// polynomial into monotone intervals. Touching roots cannot be local minima
// of the squared distance unless the derivative also changes sign there.
function roots(coefficients: number[]): number[] {
  while (coefficients.at(-1) === 0) coefficients.pop()
  if (coefficients.length < 2) return []
  if (coefficients.length === 2) {
    const t = -coefficients[0] / coefficients[1]
    return t > 0 && t < 1 ? [t] : []
  }
  function evaluate(t: number) {
    let result = 0
    for (let i = coefficients.length - 1; i >= 0; i--) result = result * t + coefficients[i]
    return result
  }
  const extrema = roots(coefficients.slice(1).map((c, i) => c * (i + 1)))
  const solutions: number[] = []
  let a = 0
  let fa = coefficients[0]
  for (const b of [...extrema, 1]) {
    const fb = evaluate(b)
    if (fa * fb < 0) {
      let lo = a
      let hi = b
      for (let i = 0; i < 46; i++) {
        const mid = (lo + hi) / 2
        if (evaluate(mid) * fa > 0) lo = mid
        else hi = mid
      }
      solutions.push((lo + hi) / 2)
    } else if (fb === 0 && b !== 1) solutions.push(b)
    a = b
    fa = fb
  }
  return solutions
}

/** Cubic power basis P(t) = a + v t + w t² + u t³. Straight spans need no table. */
export class Span {
  readonly track: Track
  readonly a: Point
  readonly b: Point
  readonly length: number
  private readonly v: Point
  private readonly w: Point
  private readonly u: Point
  private readonly table?: Float64Array

  constructor(track: Track, a: Point, b: Point) {
    this.track = track
    this.a = a
    this.b = b
    check((track.c1 === undefined) === (track.c2 === undefined), 'Provide both control points')
    if (track.c1 !== undefined && track.c2 !== undefined) {
      checkPoint(track.c1)
      checkPoint(track.c2)
      const p = subtract(track.c1, a)
      const q = subtract(track.c2, track.c1)
      const r = subtract(b, track.c2)
      this.v = { x: 3 * p.x, y: 3 * p.y, z: 3 * p.z }
      this.w = { x: 3 * (q.x - p.x), y: 3 * (q.y - p.y), z: 3 * (q.z - p.z) }
      this.u = { x: r.x - 2 * q.x + p.x, y: r.y - 2 * q.y + p.y, z: r.z - 2 * q.z + p.z }
      const table = new Float64Array(65)
      for (let i = 1; i < table.length; i++) {
        table[i] = table[i - 1] + this.integral((i - 1) / 64, i / 64)
      }
      this.table = table
      this.length = table[64]
    } else {
      this.v = subtract(b, a)
      this.w = this.u = { x: 0, y: 0, z: 0 }
      this.length = Math.sqrt(dot(this.v, this.v))
    }
    check(this.length >= 0.05, 'Track must be at least 5 cm long')
  }

  private derivative(t: number): Point {
    const { v, w, u } = this
    return {
      x: v.x + t * (2 * w.x + 3 * t * u.x),
      y: v.y + t * (2 * w.y + 3 * t * u.y),
      z: v.z + t * (2 * w.z + 3 * t * u.z),
    }
  }

  private speed(t: number) {
    const d = this.derivative(t)
    return Math.sqrt(dot(d, d))
  }

  // Five-point Gauss-Legendre quadrature of |P'(t)|, including the grade.
  private integral(lo: number, hi: number, depth = 0): number {
    const h = (hi - lo) / 2
    const m = lo + h
    const p = h * 0.5384693101056831
    const q = h * 0.906179845938664
    const center = this.speed(m)
    const length =
      h *
      (0.5688888888888889 * center +
        0.4786286704993665 * (this.speed(m - p) + this.speed(m + p)) +
        0.2369268850561891 * (this.speed(m - q) + this.speed(m + q)))
    // A second rule catches tight bends near a stationary point. Only refine
    // those cells, so the ordinary case still uses one small table lookup.
    const d = h * Math.sqrt(3 / 5)
    const estimate = (h * (8 * center + 5 * (this.speed(m - d) + this.speed(m + d)))) / 9
    if (depth < 12 && Math.abs(length - estimate) > 1e-9) {
      return this.integral(lo, m, depth + 1) + this.integral(m, hi, depth + 1)
    }
    return length
  }

  parameter(s: number): number {
    check(Number.isFinite(s) && s >= -EPS && s <= this.length + EPS, 'Cursor outside track')
    if (s <= 0) return 0
    if (s >= this.length) return 1
    const table = this.table
    if (!table) return s / this.length
    let i = 0
    let j = table.length - 1
    while (j - i > 1) {
      const m = (i + j) >>> 1
      if (table[m] <= s) i = m
      else j = m
    }
    const base = i / 64
    let lo = base
    let hi = j / 64
    let t = base + (s - table[i]) / (table[j] - table[i]) / 64
    // Safeguard Newton at stationary handles by keeping a bisection bracket.
    for (let k = 0; k < 24; k++) {
      const error = table[i] + this.integral(base, t) - s
      if (Math.abs(error) < 1e-10) break
      if (error > 0) hi = t
      else lo = t
      const next = t - error / this.speed(t)
      t = next > lo && next < hi ? next : (lo + hi) / 2
    }
    return t
  }

  private position(t: number): Point {
    const { a, b, v, w, u } = this
    if (t === 1 || !this.table) return lerp(a, b, t)
    return {
      x: a.x + t * (v.x + t * (w.x + t * u.x)),
      y: a.y + t * (v.y + t * (w.y + t * u.y)),
      z: a.z + t * (v.z + t * (w.z + t * u.z)),
    }
  }

  sample(s: number, dir: 1 | -1): Sample {
    check(dir === 1 || dir === -1, 'Invalid orientation')
    const t = this.parameter(s)
    let d = this.derivative(t)
    if (dot(d, d) < 1e-20) {
      // Coincident end handles are common on imported curves.
      d = this.derivative(t < 1 ? t + 1e-6 : t - 1e-6)
    }
    return { position: this.position(t), tangent: unit(d, dir) }
  }

  nearest(point: Point, horizontal: boolean): Hit {
    const { a, v, w, u } = this
    const p = subtract(a, point)
    const product = horizontal ? (b: Point, c: Point) => b.x * c.x + b.z * c.z : dot
    // Critical points satisfy (P(t) - point) · P'(t) = 0, including on loops.
    const critical = this.table
      ? roots([
          product(p, v),
          product(v, v) + 2 * product(p, w),
          3 * (product(p, u) + product(v, w)),
          4 * product(v, u) + 2 * product(w, w),
          5 * product(w, u),
          3 * product(u, u),
        ])
      : product(v, v) === 0
        ? []
        : [Math.max(0, Math.min(1, -product(p, v) / product(v, v)))]
    let t = 0
    let best = product(p, p)
    for (const candidate of [...critical, 1]) {
      const delta = subtract(this.position(candidate), point)
      const distance2 = product(delta, delta)
      if (distance2 < best) {
        t = candidate
        best = distance2
      }
    }
    const i = Math.floor(t * 64)
    const s = this.table ? this.table[i] + this.integral(i / 64, t) : t * this.length
    const cursor: Cursor = { track: this.track.id, dir: 1, s }
    return { ...this.sample(s, 1), cursor, distance: Math.sqrt(best) }
  }
}
