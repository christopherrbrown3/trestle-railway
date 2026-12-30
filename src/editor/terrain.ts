import { check } from '../rail/geometry.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, hypot, max, min } from '../world/math.ts'
import type { Layout, Stroke } from '../world/types.ts'

export type Brush = 'raise' | 'lower' | 'flatten'
export const BRUSHES: Record<Brush, string> = { raise: 'Raise', lower: 'Lower', flatten: 'Flatten' }
export const SIZES = { small: 5, medium: 11, large: 22 } as const
export type Size = keyof typeof SIZES
/** Height change at the centre of one dab, in metres. */
export const STEP = 0.9
/** Seconds a brush rests in one place before it starts to build there, and dabs a second after that. */
export const REST = 0.35
export const RATE = 3
/** The most that one rest can build, in dabs. */
const MOST = 60
/** A place where the brush was held still, and how many dabs' worth it built there. */
export type Rest = { x: number; z: number; dabs: number }

/**
 * Time passing under a held brush. After a moment's rest the ground keeps rising or sinking there,
 * so a hill takes one long press and not a row of clicks. A slow picture counts as a short one:
 * the ground never leaps because the computer paused.
 */
export function dwell(rests: Rest[], still: number, dt: number, x: number, z: number) {
  const step = min(dt, 0.05)
  const over = min(step, still + step - REST)
  if (over > 0) {
    const last = rests.at(-1)
    if (last && last.x === x && last.z === z) last.dabs = min(MOST, last.dabs + over * RATE)
    else rests.push({ x, z, dabs: over * RATE })
  }
  return still + step
}

/** Dab positions along a drag, spaced so overlapping dabs build up evenly. */
export function trail(points: readonly [number, number][], radius: number) {
  const spacing = max(1, radius * 0.45)
  const out: [number, number][] = []
  for (const [i, p] of points.entries()) {
    if (!i) {
      out.push(p)
      continue
    }
    const last = out[out.length - 1]
    const gap = hypot(p[0] - last[0], p[1] - last[1])
    for (let k = 1; k * spacing <= gap; k++) {
      const t = (k * spacing) / gap
      out.push([last[0] + (p[0] - last[0]) * t, last[1] + (p[1] - last[1]) * t])
    }
  }
  return out
}

/**
 * Brush strokes for one gesture, given to the layout. A flattening drag levels to the height where
 * it began. Points are clamped to the board so a stroke at the edge still counts.
 */
export function sculpt(
  layout: Layout,
  field: Field,
  brush: Brush,
  points: readonly [number, number][],
  radius: number,
  level?: number,
  rests: readonly Rest[] = [],
): Stroke[] {
  const strokes = dabs(layout, field, brush, points, radius, level, rests)
  layout.strokes.push(...strokes)
  return strokes
}

/** The same strokes without giving them to the layout, to show what a gesture is about to do. */
export function dabs(
  layout: Pick<Layout, 'width' | 'depth'>,
  field: Field,
  brush: Brush,
  points: readonly [number, number][],
  radius: number,
  level?: number,
  rests: readonly Rest[] = [],
): Stroke[] {
  check(BRUSHES[brush], 'Choose raise, lower or flatten.')
  check(radius >= 1 && radius <= 60, 'Choose a brush from 1 to 60 m.')
  check(points.length > 0, 'Drag across the ground to shape it.')
  const hw = layout.width / 2,
    hd = layout.depth / 2
  const inside = (x: number, z: number) => [clamp(x, -hw, hw), clamp(z, -hd, hd)]
  const spots = trail(points, radius).map(([x, z]) => inside(x, z))
  const [x0, z0] = spots[0]
  const target = brush === 'flatten' ? round(level ?? field.at(x0, z0)) : undefined
  // Overlapping dabs along a drag add up to about one step across the path.
  const way = brush === 'flatten' ? 0 : brush === 'raise' ? STEP : -STEP
  const dab = (x: number, z: number, delta: number) => {
    const stroke: Stroke = {
      x: round(x),
      z: round(z),
      radius: round(radius),
      delta: round(delta, 1000),
    }
    if (target !== undefined) stroke.target = target
    return stroke
  }
  const strokes = spots.map(([x, z]) => dab(x, z, way * (spots.length > 1 ? 0.45 : 1)))
  if (way)
    for (const rest of rests) {
      const [x, z] = inside(rest.x, rest.z)
      strokes.push(dab(x, z, way * rest.dabs))
    }
  check(
    brush === 'flatten' || strokes.some((s) => abs(s.delta) > 0),
    'Drag a shorter distance to shape the ground.',
  )
  return strokes
}

function round(n: number, k = 100) {
  return Math.round(n * k) / k
}
