import { type Point, sides, type Workshop } from './workshop.ts'

export const snow = 0xe8f3ff
const shade = 0xc2d6e5

// Sweep from the ridge over the roof guards and back under a broken lip.
// Opposite faces use the same even function of x at z=0 so there is no ridge seam.
export function snowSlope(b: Workshop, width: number, run: number, peak: number, slope: number) {
  const leanTo = slope === 0
  const phase = b.random() * Math.PI * 2
  const samples = Math.ceil(width / 0.46)
  const profile = (x: number): Point[] => {
    const wave = Math.sin(2.18 * x + phase)
    const ripples = Math.sin(5.67 * x - phase) * 0.019 + 0.017 * wave
    const melt = Math.max(0, wave + 0.34 * Math.sin(8.13 * x) + 0.16 * Math.cos(x * 1.34) - 0.56)
    const lip = run + (leanTo ? 0.022 : 0.092) - 0.32 * melt
    const height = 0.183 + ripples - 0.055 * melt
    const p = (z: number, layer: number): Point => [x, peak - slope * z + layer, z]
    return [
      p(0, 0.242 + 0.016 * Math.cos(x * 1.61)),
      p(0.14, 0.234 + 0.015 * wave),
      p(Math.min(0.56 * run, run - 0.83), 0.216 + 0.026 * Math.sin(phase + x * 1.28)),
      p(run - 0.62, 0.187 + ripples * 0.54),
      p(lip - 0.15, height + 0.009),
      p(lip - 0.038, height),
      p(lip, height - 0.041),
      p(lip - 0.016, 0.058),
      p(lip - 0.097, 0.027),
    ]
  }
  let a = profile(-width / 2)
  for (let i = 1; i <= samples; i++) {
    const c = profile(width * (i / samples - 0.5))
    for (let j = 1; j < a.length; j++) {
      b.face('lime', j >= 7 ? shade : snow, a[j], c[j], c[j - 1], a[j - 1], [
        a[j][0] / 4,
        a[j][2] / 4,
        c[j][0] / 4,
        a[j - 1][2] / 4,
      ])
    }
    a = c
  }
  for (const s of sides) {
    const x = s * width * 0.5
    const edge = profile(x)
    if (s < 0) edge.reverse()
    const center: Point = [x, peak - (slope * run) / 2 + 0.026, run / 2]
    for (let j = 1; j < edge.length; j++) b.face('lime', shade, center, edge[j - 1], edge[j])
  }
  // Irregular clusters where the drips freeze beneath the gutter.
  if (!leanTo) {
    for (let x = -width / 2 + 0.57; x < width / 2 - 0.39; x += 1.78 + 2.2 * b.random()) {
      const count = 1 + Math.floor(4 * b.random())
      for (let i = 0; i < count; i++) {
        const length = (0.15 + 0.23 * b.random()) * (i === 1 ? 1 : 0.62)
        b.turn(
          'matt',
          0xbad5e1,
          x + 0.114 * i + b.random() * 0.064,
          peak - slope * run - 0.068,
          run + 0.105,
          [
            [-length, 0],
            [-0.039, 0.026],
            [0, 0.038],
          ],
          5,
        )
      }
    }
  }
}

// Short accumulations on exposed ledges. The base is buried in the supporting trim.
export function dust(b: Workshop, x: number, y: number, z: number, w: number, d: number, h: number) {
  b.turn(
    'lime',
    snow,
    x,
    y,
    z,
    [
      [-0.014, w * 0.51],
      [h, w * 0.336],
      [h * 1.09, 0],
    ],
    w < 0.4 ? 6 : 8,
    d / w,
  )
}
