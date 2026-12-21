import { facades } from '../joinery.ts'
import {
  brass,
  halfTurn,
  iron,
  lettering,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from '../workshop.ts'
import { chimney, entrance, lamp, pier, sash, sill, steps, upright } from './camphouse.ts'

const stone = 0xd6c5a8
const cream = 0xffedc6
const floor = 0.51
const width = 7.24,
  depth = 9.2

function storefront(b: Workshop, trim: number) {
  b.panel('timber', trim, 0, 1.96, 0.032, 6.61, 2.91, undefined, 0.54, 0.85)
  entrance(b, floor, tint(trim, 1.36), tint(trim, 1.18), 'store')
  // Continuous transom, with deep-set plate glass and a panelled kickboard below it.
  for (const i of [-1, 0, 1]) {
    const x = 2.145 * i
    b.glass(x, 3.025, 0.057, 2.042, 0.423, 0, 'panes')
    for (const s of sides) b.trim('timber', cream, x + s * 0.351, 3.025, 0.082, 0.04, 0.421, 0.052)
    if (i === 0) continue
    b.glass(x, 1.892, 0.065, 2.054, 1.63, b.pick([0, 1]), 'panes')
    b.trim('timber', trim, x, 1.898, 0.111, 0.061, 1.67, 0.094)
    for (const s of sides) {
      b.trim('timber', trim, x + s * 0.995, 1.888, 0.088, 0.076, 1.68, 0.11)
      b.panel('timber', 0x1e2f28, x + s * 0.483, 0.743, 0.04, 0.85, 0.313)
      b.box('timber', tint(trim, 1.19), x + s * 0.483, 0.743, 0.06, 0.782, 0.248, 0.039)
    }
    sill(b, x, 1.076, 2.17, trim)
    upright(b, trim, i * 3.22, 1.882, 0.128, 2.897, 0.185, 0.21)
    lamp(b, 1.066 * i, 2.444)
  }
  for (const y of [2.769, 3.298]) b.dressed('timber', trim, 0, y, 0.087, 6.467, 0.118, 0.122)
  b.dressed('timber', cream, 0, 2.831, 0.157, 6.462, 0.042, 0.044)
  for (const s of sides) {
    b.beam('metal', brass, [2.613, 2.469, 0.087], [2.613 + s * 0.252, 2.282, 0.101], 0.007)
    upright(b, trim, s * 1.061, 3.046, 0.124, 0.419, 0.124)
  }
  b.box('timber', trim, 2.613, 2.158, 0.103, 0.688, 0.27, 0.031)
  b.panel('signs', 0xffffff, 2.613, 2.158, 0.123, 0.66, 0.247, lettering('open'))
}

function barrel(b: Workshop) {
  const wood = 0xbb8a52
  b.turn(
    'timber',
    wood,
    0,
    0,
    0,
    [
      [0, 0.24],
      [0.143, 0.266],
      [0.38, 0.278],
      [0.573, 0.268],
      [0.721, 0.24],
      [0.721, 0.21],
      [0.696, 0.21],
      [0.696, 0],
    ],
    16,
  )
  for (const [y, r] of [
    [0.05, 0.253],
    [0.215, 0.276],
    [0.493, 0.278],
    [0.651, 0.259],
  ])
    b.turn(
      'tin',
      iron,
      0,
      0,
      0,
      [
        [y - 0.02, r],
        [y + 0.02, r],
        [y + 0.02, r - 0.012],
      ],
      16,
    )
  b.spot(0, 0, 1.16, 1.16)
}

function produce(b: Workshop) {
  const wood = tint(0xcf9f69, 0.89 + b.random() * 0.15)
  for (const s of sides) {
    for (const t of sides) b.box('timber', wood, s * 0.312, 0.341, t * 0.192, 0.063, 0.682, 0.069)
    for (let j = 0; j < 6; j++) {
      b.box('timber', wood, 0, 0.064 + j * 0.114, s * 0.239, 0.73, 0.089, 0.024)
      b.box('timber', wood, s * 0.35, 0.064 + j * 0.114, 0, 0.024, 0.089, 0.442)
    }
    b.beam(
      'timber',
      wood,
      [-0.29, s * 0.106 + 0.178, 0.26],
      [0.29, 0.178 - s * 0.106, 0.26],
      0.046,
      0.026,
    )
  }
  b.box('timber', 0x483421, 0, 0.317, 0, 0.661, 0.628, 0.421)
  for (let i = -2; i <= 2; i++)
    for (let j = -1; j <= 1; j++) {
      const col = b.pick([0x933d26, 0xc87330, 0xa7a04d])
      b.turn(
        'lime',
        col,
        i * 0.13,
        0.64 + b.random() * 0.03,
        j * 0.135,
        [
          [-0.036, 0.048],
          [0, 0.066],
          [0.041, 0.058],
          [0.061, 0.029],
          [0.056, 0],
        ],
        7,
      )
    }
  b.spot(0, 0, 1.25, 0.94)
}

function platform(b: Workshop, paint: number, side: number) {
  const front = 1.874
  b.spot(0, 0.94, 12.5, 5.3)
  b.box('timber', 0x503d30, 0, 0.38, 1, 7.342, 0.16, 2)
  for (let i = 0; i < 13; i++)
    b.box(
      'timber',
      tint(0x987e63, 0.89 + b.random() * 0.19),
      0,
      0.48,
      ((i + 0.5) * 2) / 13,
      7.363,
      0.061,
      2 / 13 - 0.006,
    )
  b.dressed('timber', paint, 0, 0.361, 2.019, 7.376, 0.198, 0.098)
  b.at(0, 0, 2.038, 0, () => steps(b, 2.404, floor, 3, 0xa58e76))
  for (const s of sides) {
    for (const x of [s * 3.39, s * 1.37]) {
      pier(b, x, front, 0.31)
      upright(b, paint, x, 1.766, front, 2.534, 0.166)
      b.dressed('timber', paint, x, 0.744, front, 0.239, 0.474, 0.239)
      for (const y of [0.563, 0.945, 2.834, 2.96])
        b.dressed('timber', cream, x, y, front, 0.272, 0.066, 0.272)
      b.beam(
        'timber',
        paint,
        [x, 2.49, front],
        [x + (x === s * 3.39 ? -s : s) * 0.542, 3.051, front],
        0.116,
        0.112,
      )
      b.beam('timber', paint, [x, 2.496, front], [x, 3.208, front - 0.624], 0.103)
      b.at(x, 3.145, 1.073, 0, () => b.box('timber', paint, 0, 0, 0, 0.148, 0.17, 2.13), 0.201)
    }
    for (const y of [0.682, 1.423])
      b.at(3.39 * s, y, front / 2, rightAngle, () =>
        b.dressed('timber', paint, 0, 0, 0, front, 0.098, 0.12, false),
      )
    for (let j = 1; j < 9; j++)
      b.box('timber', paint, s * 3.39, 1.05, (front * j) / 9, 0.058, 0.71, 0.058)
  }
  b.at(side * 2.187, floor, 1.255, 0.072, () => produce(b))
  b.at(-side * 2.663, floor, 1.154, -0.088, () => barrel(b))
  b.dressed('timber', paint, 0, 3.052, front, 7.226, 0.207, 0.211)
  b.at(0, 3.613, 0, 0, () => b.tinRoof(0x6d7370, 7.59, 2.273, 0.464))
  b.dressed('timber', 0x533728, 0, 2.913, 2.14, 7.438, 0.448, 0.117)
  b.panel('signs', 0xfff1df, 0, 2.873, 2.204, 7.29, 0.365, lettering('store'))
  b.dressed('timber', cream, 0, 2.684, 2.125, 7.484, 0.05, 0.174)
}

// Stepped parapet and corbel table. The shallow roof falls to the yard
// behind the shop. The bottom brick courses pick up splash from the walk.
export function store(b: Workshop) {
  const trim = b.pick([0x54766a, 0x83624e, 0x566673])
  const side = b.pick(sides)
  const brick = tint(0xb87860, 0.925 + b.random() * 0.11)
  b.spot(0, 0, width * 2, depth * 2)
  b.box('granite', 0xa79379, 0, -0.202, 0, width + 0.18, 1.319, depth + 0.17)
  // One continuous course and one pilaster per corner keep the horizontal
  // faces from overlapping where two elevations meet.
  b.dressed('lime', stone, 0, 0.474, 0, width + 0.248, 0.155, depth + 0.248)
  b.dressed('lime', stone, 0, 3.91, 0, width + 0.259, 0.097, depth + 0.259)
  b.box('brick', brick, 0, 6.541, 0, width + 0.248, 0.149, depth + 0.248)
  b.dressed('lime', stone, 0, 6.716, 0, width + 0.406, 0.159, depth + 0.406)
  for (const s of sides)
    for (const t of sides) {
      const x = s * (width / 2 - 0.109),
        z = t * (depth / 2 - 0.109)
      b.box('brick', tint(brick, 0.932), x, 3.566, z, 0.423, 6.18, 0.423)
      for (const y of [0.646, 3.823, 6.415]) b.dressed('lime', stone, x, y, z, 0.508, 0.119, 0.508)
    }
  facades(b, width, depth, (w, i) => {
    for (const [bottom, top, low, high] of [
      [0.4, 1.2, 0.41, 1],
      [1.2, 5.92, 1, 0.93],
      [5.92, 6.776, 0.93, 0.64],
    ])
      b.panel(
        'brick',
        brick,
        0,
        (bottom + top) / 2,
        0,
        w,
        top - bottom,
        [0, bottom / 3.52, w / 3.52, top / 3.52],
        low,
        high,
      )
    if (i % 2) {
      for (const x of [-3.2, -1.067, 1.067, 3.2])
        for (const y of [2.187, 5.255]) sash(b, x, y, 0.966, 1.774, cream, true)
      for (const x of [-3.91, 3.91]) {
        b.post('tin', iron, x, 0.083, 0.184, 6.663, 0.059)
        for (const h of [0.66, 3.591, 6.344]) b.box('tin', iron, x, h, 0.124, 0.151, 0.064, 0.263)
      }
    } else {
      for (const x of [-2.418, -0.806, 0.806, 2.418]) sash(b, x, 5.174, 0.967, 1.889, cream, true)
      if (i === 2) {
        for (const s of sides) sash(b, s * 2.14, 2.147, 1.04, 1.823, cream, true)
        entrance(b, floor, trim, trim, 'house')
        b.box('granite', stone, 0, 0.196, 0.332, 1.765, 0.613, 0.665)
        b.at(0, 0, 0.655, 0, () => steps(b, 1.77, floor, 3, 0x8d7663))
      } else {
        storefront(b, trim)
        platform(b, trim, side)
        b.box('brick', brick, 0, 7.206, -0.113, w, 0.892, 0.236)
        for (let j = -11; j <= 11; j++)
          b.box(
            'brick',
            tint(brick, 0.862 + 0.18 * b.random()),
            j * 0.305,
            7.652,
            0.091,
            0.142,
            0.213,
            0.213,
          )
        b.dressed('lime', stone, 0, 7.812, -0.018, w + 0.324, 0.151, 0.513)
        b.box('timber', 0x463e2f, 0, 7.139, 0.084, 6.72, 0.806, 0.116)
        b.panel('signs', 0xffffff, 0, 7.139, 0.148, 6.628, 0.749, lettering('coal'))
      }
    }
  })
  b.at(0, 6.903, depth / 2 - 0.07, halfTurn, () => b.tinRoof(0x787473, width - 0.14, depth, 0.087))
  chimney(b, -2.384, -2.745, 6.28, 8.247)
}
