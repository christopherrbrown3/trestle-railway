import { check } from '../rail/geometry.ts'
import type { Field } from '../world/field.ts'
import { abs, clamp, hypot, max } from '../world/math.ts'
import type { Layout, Stroke } from '../world/types.ts'

export type Brush = 'raise' | 'lower' | 'flatten'
export const BRUSHES: Record<Brush, string> = { raise: 'Raise', lower: 'Lower', flatten: 'Flatten' }
export const SIZES = { small: 5, medium: 11, large: 22 } as const
export type Size = keyof typeof SIZES
/** Height change at the centre of one dab, in metres. */
const STEP = 0.9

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
 * Brush strokes for one gesture. A flattening drag levels to the height where
 * it began. Points are clamped to the board so a stroke at the edge still counts.
 */
export function sculpt(
  layout: Layout,
  field: Field,
  brush: Brush,
  points: readonly [number, number][],
  radius: number,
  level?: number,
): Stroke[] {
  check(BRUSHES[brush], 'Choose raise, lower or flatten.')
  check(radius >= 1 && radius <= 60, 'Choose a brush from 1 to 60 m.')
  check(points.length > 0, 'Drag across the ground to shape it.')
  const hw = layout.width / 2,
    hd = layout.depth / 2
  const dabs = trail(points, radius).map(([x, z]) => [clamp(x, -hw, hw), clamp(z, -hd, hd)])
  const [x0, z0] = dabs[0]
  const target = brush === 'flatten' ? round(level ?? field.at(x0, z0)) : undefined
  // Overlapping dabs along a drag add up to about one step across the path.
  const each =
    brush === 'flatten' ? 0 : (brush === 'raise' ? 1 : -1) * STEP * (dabs.length > 1 ? 0.45 : 1)
  const strokes = dabs.map(([x, z]) => {
    const stroke: Stroke = {
      x: round(x),
      z: round(z),
      radius: round(radius),
      delta: round(each, 1000),
    }
    if (target !== undefined) stroke.target = target
    return stroke
  })
  check(
    brush === 'flatten' || strokes.some((s) => abs(s.delta) > 0),
    'Drag a shorter distance to shape the ground.',
  )
  layout.strokes.push(...strokes)
  return strokes
}

function round(n: number, k = 100) {
  return Math.round(n * k) / k
}
