import { facades } from '../joinery.ts'
import {
  brass,
  iron,
  lettering,
  type Point,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from '../workshop.ts'
import { entrance, gableEnd, lamp, ridge, sill, upright, whitewash } from './camphouse.ts'

const floor = 0.668
const trim = 0xf4edd9
const lead = 0x364241
const width = 6.81,
  depth = 10.3
const eave = 4.88,
  peak = 7.74
const tower = 2.896

// Two pointed lights and their tracery. Use the same UVs through the
// spring line so the reflection and warm interior continue into the arch.
function lancet(
  b: Workshop,
  x: number,
  base: number,
  r: number,
  h: number,
  slot: number,
  frame: number,
) {
  const spring = base + h,
    rise = 1.54 * r
  const u = slot / 4 + 0.125,
    v = (y: number) => 0.005 + (0.99 * (y - base)) / (h + rise)
  const margin = 0.118
  const step = 7
  if (h) {
    b.panel('panes', 0xc3ced2, x, base + h / 2, 0.048, r * 2, h, [
      u - 0.119,
      0.005,
      u + 0.119,
      v(spring),
    ])
    for (const s of sides) {
      upright(b, trim, x + s * (r + 0.061), base + h / 2, 0.089, h, 0.128, 0.164)
      b.trim('timber', frame, x + s * (r - 0.012), base + h / 2, 0.093, 0.052, h, 0.086)
      b.trim('timber', lead, x + s * r * 0.495, base + h / 2, 0.077, 0.021, h, 0.028)
    }
    for (let j = 1; j < 5; j++)
      b.trim('timber', lead, x, base + (h * j) / 5, 0.077, r * 2, 0.024, 0.032)
    sill(b, x, base, r * 2 + 0.419, trim)
    b.trim('timber', frame, x, base + 0.023, 0.081, 2 * r, 0.052, 0.093)
  }
  for (const s of sides) {
    const pt = (i: number, extra: number, z: number): Point => {
      const t = i / step
      return [x + s * (r + extra) * (1 - t * t), spring + (rise + extra * 1.21) * t, z]
    }
    const uv = (p: Point) => [u + (0.119 * (p[0] - x)) / r, v(p[1])] as const
    // Always wind counterclockwise when looking into the opening.
    for (let i = 0; i < step; i++) {
      const a = s > 0 ? i : i + 1,
        c = s > 0 ? i + 1 : i
      const start = pt(a, 0, 0.048),
        end = pt(c, 0, 0.048)
      b.face('panes', 0xe8cc90, [x, spring, 0.048], start, end, undefined, [
        u,
        v(spring),
        ...uv(start),
        ...uv(end),
      ])
      const left = pt(a, 0, 0.171),
        right = pt(c, 0, 0.171)
      b.face('timber', trim, left, pt(a, margin, 0.171), pt(c, margin, 0.171), right)
      b.face('timber', frame, left, right, end, start)
      b.face(
        'timber',
        trim,
        pt(c, margin, 0.171),
        pt(a, margin, 0.171),
        pt(a, margin, 0),
        pt(c, margin, 0),
      )
      b.face(
        'timber',
        frame,
        pt(a, -0.036, 0.116),
        pt(a, 0, 0.116),
        pt(c, 0, 0.116),
        pt(c, -0.036, 0.116),
      )
    }
    b.beam('timber', frame, [x, spring, 0.082], pt(4, 0, 0.082), 0.029, 0.036)
    b.beam(
      'timber',
      lead,
      [x + s * r * 0.51, spring, 0.081],
      [x, spring + rise * 0.652, 0.081],
      0.023,
    )
    b.box('timber', trim, x + s * (r + 0.068), spring, 0.098, 0.193, 0.08, 0.2)
  }
  b.trim('timber', frame, x, spring, 0.094, r * 2, 0.062, 0.083)
  b.trim('timber', frame, x, base + (h + rise) / 2, 0.089, 0.052, h + rise, 0.051)
}

function landing(b: Workshop, paint: number) {
  b.spot(0, 0.439, 6.06, 4.33)
  // A top landing and three stone treads. Each tread returns past the riser.
  for (let j = 0; j < 4; j++) {
    const top = floor * (1 - j / 4)
    const d = j ? 0.309 : 0.93
    const z = j ? 0.93 + (j - 0.5) * 0.309 : 0.465
    b.box('granite', 0x9f9484, 0, (top - 0.383) / 2, z, 2.886, top + 0.261, d)
    b.dressed('lime', 0xbfb3a0, 0, top - 0.066, z + 0.009, 2.96, 0.133, d + 0.018)
  }
  for (const s of sides) {
    const x = s * 1.285
    for (const z of [0.172, 0.803, 1.655]) {
      const low = z > 1 ? 0.167 : floor
      upright(b, paint, x, low + 0.427, z, 0.878, 0.104)
      b.dressed('timber', trim, x, low + 0.911, z, 0.167, 0.087, 0.173)
      b.box('tin', lead, x, low + 0.056, z, 0.167, 0.094, 0.164)
    }
    for (const y of [0.183, 0.812]) {
      b.beam('timber', paint, [x, floor + y, 0.16], [x, floor + y, 0.8], 0.072)
      b.beam('timber', paint, [x, floor + y, 0.8], [x, 0.167 + y, 1.655], 0.072)
    }
    for (let j = 0; j < 3; j++) {
      b.box('timber', paint, x, floor + 0.485, 0.324 + j * 0.16, 0.047, 0.629, 0.046)
      b.box('timber', paint, x, floor + 0.357 - j * 0.125, 1.017 + j * 0.213, 0.047, 0.642, 0.046)
    }
  }
}

function belfry(b: Workshop, paint: number) {
  const side = tower - 0.302
  facades(b, side, side, () => {
    b.clapboards(whitewash, side, 8.051, 10.503)
    b.panel('timber', 0x211d1c, 0, 9.217, 0.041, 1.576, 1.827)
    for (let j = 0; j < 12; j++) {
      b.at(
        0,
        8.417 + 0.146 * j,
        0.114,
        0,
        () => b.box('timber', paint, 0, 0, 0, 1.581, 0.061, 0.21),
        0.733,
      )
    }
    for (const s of sides) {
      upright(b, trim, s * (side / 2 - 0.062), 9.242, 0.048, 2.494, 0.213, 0.148)
      upright(b, trim, s * 0.837, 9.248, 0.139, 1.863, 0.162, 0.227)
    }
    b.dressed('timber', trim, 0, 10.167, 0.088, 1.942, 0.15, 0.273)
    sill(b, 0, 8.337, 1.946, trim)
    for (let i = -5; i <= 5; i++) b.box('timber', trim, i * 0.224, 10.364, 0.107, 0.095, 0.133, 0.196)
  })
  for (const [y, w] of [
    [7.843, 3.037],
    [7.997, 3.279],
    [10.486, 2.921],
    [10.605, 3.139],
  ])
    b.dressed('timber', trim, 0, y, 0, w, 0.166, w)
  b.box('tin', paint, 0, 8.092, 0, 3.348, 0.07, 3.348)
  b.box('tin', paint, 0, 10.729, 0, 3.228, 0.107, 3.228)
  // A square skirt below the eight folded faces of the spire.
  for (let i = 0; i < 4; i++)
    b.at(0, 0, 0, i * rightAngle, () => {
      b.face(
        'tin',
        paint,
        [-1.602, 10.763, 1.602],
        [1.602, 10.763, 1.602],
        [0.93, 11.284, 0.93],
        [-0.93, 11.284, 0.93],
      )
      b.beam('tin', paint, [1.602, 10.766, 1.602], [0.93, 11.28, 0.93], 0.046)
    })
  b.box('tin', paint, 0, 11.28, 0, 1.906, 0.104, 1.906)
  b.turn(
    'tin',
    paint,
    0,
    0,
    0,
    [
      [11.322, 0.937],
      [11.828, 0.742],
      [14.996, 0.056],
      [15.026, 0],
    ],
    8,
  )
  for (let i = 0; i < 8; i++)
    b.at(0, 0, 0, (i * Math.PI) / 4, () =>
      b.beam('tin', tint(paint, 1.28), [0, 11.747, 0.771], [0, 14.986, 0.06], 0.035),
    )
  b.turn(
    'metal',
    brass,
    0,
    14.985,
    0,
    [
      [-0.106, 0.076],
      [0, 0.13],
      [0.102, 0.087],
      [0.141, 0],
    ],
    12,
  )
  b.dressed('tin', iron, 0, 15.723, 0, 0.661, 0.081, 0.069)
  b.box('tin', iron, 0, 15.528, 0, 0.087, 1.083, 0.087)
}

function porchTower(b: Workshop, paint: number, door: number) {
  b.dressed('timber', trim, 0, floor, 0, tower + 0.222, 0.168, tower + 0.222)
  b.dressed('timber', trim, 0, 4.97, 0, tower + 0.304, 0.171, tower + 0.304)
  b.box('granite', 0x9d907c, 0, -0.091, 0, tower + 0.18, 1.51, tower + 0.18)
  facades(b, tower, tower, (w, i) => {
    b.clapboards(whitewash, w, floor, 7.843)
    for (const s of sides) upright(b, trim, s * (w / 2 - 0.076), 4.218, 0.039, 7.189, 0.24, 0.167)
    if (i === 0) lancet(b, 0, 5.482, 0.367, 0.986, 0, paint)
    // The nave roof meets the back half of the tower. Set the side
    // lights forward of the rake and keep the sill off the corner board.
    if (i % 2) lancet(b, i === 1 ? -0.838 : 0.838, 5.482, 0.191, 1.156, 0, paint)
    if (i !== 0) return
    entrance(b, floor, trim, door, 'chapel')
    lancet(b, 0, floor + 2.331, 0.967, 0, 3, paint)
    for (const s of sides) lamp(b, s * 1.165, 2.373)
    landing(b, paint)
  })
  belfry(b, paint)
}

export function chapel(b: Workshop) {
  const paint = b.pick([0x49665e, 0x4b555e, 0x6c5342])
  const door = b.pick([0x9a4a31, 0x754630, 0x6a3930])
  const colour = tint(whitewash, 0.949 + b.random() * 0.051)
  b.spot(0, 0, width * 2, depth * 1.91)
  b.box('granite', 0xb0a08b, 0, -0.098, 0, width + 0.115, 1.546, depth + 0.115)
  b.dressed('timber', trim, 0, floor, 0, width + 0.278, 0.167, depth + 0.278)
  facades(b, width, depth, (w, i) => {
    b.clapboards(colour, w, floor, eave)
    for (const s of sides)
      upright(b, trim, s * (w / 2 - 0.069), (floor + eave) / 2, 0.039, eave - floor, 0.196, 0.15)
    if (i % 2) {
      for (const x of [-3.783, -1.261, 1.261, 3.783])
        lancet(b, x, 1.438, 0.529, 1.853, b.pick([0, 1, 3]), paint)
      b.dressed('timber', trim, 0, eave - 0.108, 0.053, w, 0.239, 0.164)
    } else {
      gableEnd(b, colour, trim, w, eave, peak)
      for (const s of sides) lancet(b, s * 2.367, 1.436, 0.433, 1.728, i === 0 ? 1 : 0, paint)
      if (i === 2) lancet(b, 0, 1.359, 0.764, 1.994, 3, paint)
    }
  })
  ridge(b, width, depth, eave, peak, trim, paint)
  b.at(0, 0, depth / 2 + 0.08, 0, () => porchTower(b, paint, door))
  // A hand-lettered service board on two posts by the foot of the steps.
  b.at(-2.144, 0, 7.912, 0.123, () => {
    for (const s of sides) {
      upright(b, trim, s * 0.393, 0.798, 0, 1.995, 0.094)
      b.spot(s * 0.393, 0, 0.67, 0.67)
    }
    b.dressed('timber', paint, 0, 1.327, 0.052, 1.046, 0.975, 0.095)
    b.panel('signs', 0xffffff, 0, 1.327, 0.104, 0.972, 0.887, lettering('chapel'))
    b.dressed('timber', trim, 0, 1.856, 0.035, 1.185, 0.098, 0.193)
  })
}
