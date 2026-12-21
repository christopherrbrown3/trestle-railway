import { facades } from '../joinery.ts'
import { brass, iron, rightAngle, sides, tint, type Workshop } from '../workshop.ts'

// Wall details use the plane of the sheathing for z = 0. The clapboard
// projects 26 mm, the glass 46 mm and the casings 140 mm.
export const whitewash = 0xfff9e4
const pitch = 0x302c29
const colours = [
  [0xcaa47c, 0xf8edd5, 0x5d3530],
  [0xb0bba5, whitewash, 0x364e45],
  [0xe4d5b7, 0xf9f0d2, 0x633931],
  [0x93a9ac, whitewash, 0x32444e],
  [0xc3866e, 0xffefd3, 0x4f4137],
]

export function upright(
  b: Workshop,
  col: number,
  x: number,
  y: number,
  z: number,
  h: number,
  w: number,
  d = w,
) {
  b.at(x, y, z, 0, () => b.dressed('timber', col, 0, 0, 0, h, w, d, false), 0, rightAngle)
}

// The flashing throws a soft shadow and a narrow wash of dirt trails
// from each end. Keep them on the existing non-writing contact batch.
export function sill(b: Workshop, x: number, y: number, w: number, colour: number, stone = false) {
  b.dressed(stone ? 'lime' : 'timber', colour, x, y - 0.055, 0.102, w, 0.11, 0.24)
  b.panel('shadow', pitch, x, y - 0.108, 0.031, w * 1.42, 0.29, [0, 0, 1, 1])
  for (const s of sides) {
    const h = 0.37 + 0.42 * b.random()
    b.panel(
      'shadow',
      0x654431,
      x + s * (w / 2 - 0.09),
      y - 0.096 - h / 2,
      0.032,
      0.16,
      h,
      [0, 0, 1, 0.336],
    )
  }
}

export function sash(
  b: Workshop,
  x: number,
  y: number,
  w: number,
  h: number,
  trim: number,
  stone = false,
  slot?: number,
) {
  b.panel('timber', pitch, x, y, 0.036, w + 0.18, h + 0.14)
  b.glass(x, y, 0.046, w, h, slot, 'panes')
  for (const s of sides) {
    b.trim('timber', trim, x + s * (w / 2 + 0.058), y, 0.074, 0.103, h + 0.04, 0.133)
    b.trim('timber', trim, x + s * (w / 2 - 0.02), y, 0.068, 0.046, h, 0.064)
    b.trim('timber', trim, x, y + s * (h / 2 - 0.027), 0.073, w, 0.054, 0.058)
    b.trim('timber', trim, x, y + (s * h) / 4, 0.062, w, 0.024, 0.025)
  }
  b.trim('timber', trim, x, y, 0.066, 0.028, h, 0.039)
  b.trim('timber', trim, x, y, 0.078, w, 0.062, 0.061)
  b.trim('timber', trim, x, y + h / 2 + 0.065, 0.077, w + 0.238, 0.107, 0.148)
  b.trim(
    stone ? 'lime' : 'timber',
    stone ? 0xcab79a : trim,
    x,
    y + h / 2 + 0.145,
    0.094,
    w + 0.32,
    0.064,
    0.19,
  )
  sill(b, x, y - h / 2, w + 0.34, stone ? 0xcab79a : trim, stone)
}

// A real panel door. Stiles, rails and stop sit at different depths.
// The two leaves of a shop or chapel door have their locks at the meeting stile.
export function entrance(
  b: Workshop,
  floor: number,
  trim: number,
  paint: number,
  kind: 'house' | 'store' | 'chapel',
) {
  const single = kind === 'house'
  const w = single ? 1 : 1.76
  b.panel('timber', pitch, 0, floor + 1.05, 0.04, w + 0.12, 2.19)
  for (const s of sides) {
    upright(b, trim, s * (w / 2 + 0.082), floor + 1.055, 0.106, 2.11, 0.154, 0.21)
    b.trim('timber', trim, s * (w / 2 - 0.006), floor + 1.054, 0.08, 0.039, 2.11, 0.108)
  }
  b.dressed('timber', trim, 0, floor + 2.18, 0.104, w + 0.36, 0.15, 0.218)
  b.dressed('timber', trim, 0, floor + 2.27, 0.115, w + 0.45, 0.06, 0.258)
  b.dressed('timber', 0x927c63, 0, floor + 0.03, 0.136, w + 0.26, 0.068, 0.35)
  for (const s of single ? [1] : sides) {
    const span = single ? w : w / 2
    b.at(single ? 0 : (s * w) / 4, floor, 0, 0, () => {
      b.panel('timber', paint, 0, 1.05, 0.06, span - 0.012, 2.07, undefined, 0.55, 0.93)
      for (const t of sides) {
        b.trim('timber', paint, t * (span / 2 - 0.068), 1.05, 0.073, 0.118, 2.071, 0.05)
        for (const y of kind === 'chapel' ? [0.53, 1.49] : [0.53]) {
          const height = y > 1 ? 0.81 : 0.57
          const x = t * (span / 4 - 0.059)
          b.panel('timber', tint(paint, 0.55), x, y, 0.063, span / 2 - 0.155, height + 0.046)
          b.box('timber', tint(paint, 1.08), x, y, 0.074, span / 2 - 0.198, height, 0.021)
        }
      }
      for (const y of [0.145, 0.953, 2.015])
        b.trim('timber', paint, 0, y, 0.073, span - 0.25, 0.14, 0.05)
      if (kind !== 'chapel') {
        const light = span - 0.258
        b.glass(0, 1.485, 0.07, light, 0.926, kind === 'store' ? 1 : 3, 'panes')
        for (const t of sides)
          b.trim('timber', paint, (t * light) / 6, 1.485, 0.088, 0.027, 0.94, 0.04)
        b.trim('timber', paint, 0, 1.485, 0.09, light, 0.029, 0.042)
      }
      const lock = -s * (span / 2 - 0.093)
      b.box('metal', 0x926c3b, lock, 0.94, 0.106, 0.073, 0.226, 0.023)
      b.at(
        lock,
        0.98,
        0.107,
        0,
        () =>
          b.turn(
            'metal',
            brass,
            0,
            0,
            0,
            [
              [0, 0.022],
              [0.048, 0.02],
              [0.071, 0.048],
              [0.105, 0.038],
              [0.119, 0],
            ],
            8,
          ),
        rightAngle,
      )
    })
  }
}

export function chimney(b: Workshop, x: number, z: number, base: number, top: number) {
  b.at(x, 0, z, 0, () => {
    facades(b, 0.58, 0.49, (w) => {
      b.panel('brick', 0xbd6c50, 0, (base + top) / 2, 0, w, top - base, undefined, 0.85, 0.32)
    })
    b.box('brick', 0x994932, 0, top - 0.26, 0, 0.656, 0.157, 0.566)
    b.dressed('lime', 0x64564c, 0, top - 0.06, 0, 0.73, 0.128, 0.64)
    b.box('lime', 0x211f1d, 0, top, 0, 0.419, 0.015, 0.328)
  })
}

// Vertical boards and raised cover strips cut to the rake, with a
// continuous backing across the joints.
export function gableEnd(
  b: Workshop,
  paint: number,
  trim: number,
  w: number,
  eave: number,
  peak: number,
) {
  b.face('timber', tint(paint, 0.58), [-w / 2, eave, 0], [w / 2, eave, 0], [0, peak, 0])
  const n = Math.ceil(w / 0.62) * 2
  const step = w / n
  const top = (x: number) => peak + 0.052 - ((peak - eave) * 2 * Math.abs(x)) / w
  for (let i = 0; i < n; i++) {
    const x = -w / 2 + i * step
    const colour = tint(paint, 0.94 + b.random() * 0.1)
    const u = b.random(),
      v = b.random()
    b.face(
      'timber',
      colour,
      [x + step, eave, 0.009],
      [x + step, top(x + step), 0.009],
      [x, top(x), 0.009],
      [x, eave, 0.009],
      [u, v, u + (top(x) - eave) / 3.6, v + step / 1.8],
    )
    if (i) {
      const height = top(x) - eave
      b.trim('timber', colour, x, eave + height / 2, 0.022, 0.054, height, 0.041)
    }
  }
  b.dressed('timber', trim, 0, eave, 0.061, w + 0.05, 0.115, 0.145)
}

export function ridge(
  b: Workshop,
  width: number,
  depth: number,
  eave: number,
  peak: number,
  trim: number,
  roof: number,
) {
  const run = width / 2 + 0.32
  const drop = ((peak - eave) * run * 2) / width
  for (const s of sides) {
    b.at(0, peak + 0.125, 0, s * rightAngle, () => {
      b.tinRoof(roof, depth + 0.66, run, drop)
      b.dressed('timber', trim, 0, -drop - 0.044, run - 0.105, depth + 0.61, 0.166, 0.107)
      for (const t of sides) {
        b.at(
          t * (depth / 2 + 0.287),
          -drop / 2 - 0.065,
          run / 2,
          rightAngle,
          () => b.dressed('timber', trim, 0, 0, 0, Math.hypot(run, drop), 0.177, 0.095),
          0,
          Math.atan2(drop, run),
        )
      }
    })
  }
  b.at(0, peak + 0.15, 0, rightAngle, () =>
    b.dressed('tin', roof, 0, 0, 0, depth + 0.74, 0.136, 0.194),
  )
}

export function pier(b: Workshop, x: number, z: number, y: number) {
  b.box('granite', 0xa39180, x, y / 2 - 0.39, z, 0.38, y + 0.78, 0.38)
  b.dressed('lime', 0x83796b, x, y - 0.045, z, 0.44, 0.09, 0.44)
  b.spot(x, z, 1.31, 1.31)
}

export function lamp(b: Workshop, x: number, y: number) {
  b.box('metal', iron, x, y, 0.135, 0.103, 0.084, 0.263)
  b.turn(
    'tin',
    0x475753,
    x,
    y,
    0.258,
    [
      [-0.079, 0],
      [-0.079, 0.153],
      [-0.053, 0.16],
      [0, 0.059],
      [0.068, 0.045],
      [0.068, 0],
    ],
    12,
  )
  b.turn(
    'bulb',
    0xf2d296,
    x,
    y,
    0.258,
    [
      [-0.218, 0],
      [-0.195, 0.051],
      [-0.146, 0.065],
      [-0.072, 0.053],
    ],
    10,
  )
}

export function steps(b: Workshop, width: number, rise: number, n: number, colour: number) {
  const h = rise / n
  for (let i = 1; i < n; i++) {
    const z = (n - i - 0.5) * 0.28
    b.box('timber', tint(colour, 0.66), 0, (i * h - 0.23) / 2, z, width - 0.1, i * h + 0.23, 0.278)
    b.dressed('timber', colour, 0, i * h - 0.027, z, width, 0.064, 0.32)
  }
  for (const s of sides) {
    b.beam(
      'timber',
      0x6c5c51,
      [s * (width / 2 - 0.085), rise - 0.22, -0.08],
      [s * (width / 2 - 0.085), -0.087, (n - 1) * 0.28],
      0.157,
      0.106,
    )
  }
}

function balustrade(b: Workshop, paint: number, length: number, open: boolean) {
  for (const y of [0.18, 0.854]) b.dressed('timber', paint, 0, y, 0, length, 0.078, 0.109, false)
  const n = Math.ceil(length / (open ? 0.38 : 0.166))
  for (let i = 1; i < n; i++)
    b.box('timber', paint, -length / 2 + (i * length) / n, 0.51, 0, 0.044, 0.643, 0.044)
  if (open) b.box('timber', paint, 0, 0.556, 0, length, 0.067, 0.061)
}

function porch(b: Workshop, trim: number, accent: number, style: number, roof: number) {
  const span = style === 0 ? 1.352 : 2.94
  const depth = style === 2 ? 1.42 : 1.76
  const front = depth - 0.117
  const open = style === 1
  const deck = 0x9d8976
  b.box('timber', 0x594437, 0, -0.125, depth / 2, span * 2 + 0.238, 0.17, depth)
  for (let j = 0; j < 11; j++)
    b.box(
      'timber',
      tint(deck, 0.86 + 0.18 * b.random()),
      0,
      -0.028,
      (depth * (j + 0.5)) / 11,
      span * 2 + 0.27,
      0.059,
      depth / 11 - 0.005,
    )
  b.dressed('timber', accent, 0, -0.118, depth, span * 2 + 0.29, 0.174, 0.075)
  b.at(0, 2.98, 0, 0, () => b.tinRoof(roof, span * 2 + 0.58, depth + 0.25, 0.452))
  b.dressed('timber', trim, 0, 2.424, front, span * 2 + 0.28, 0.182, 0.187)
  const gap = 0.826
  for (const s of sides) {
    for (const x of [s * span, s * gap]) {
      b.at(x, -0.68, front, 0, () => pier(b, 0, 0, 0.49))
      upright(b, trim, x, 1.18, front, 2.36, 0.132)
      for (const y of [0.107, 2.251]) b.box('timber', trim, x, y, front, 0.188, 0.167, 0.188)
      b.beam(
        'timber',
        trim,
        [x, 1.97, front],
        [x + (x === s * span ? -s : s) * 0.38, 2.379, front],
        0.091,
        0.087,
      )
    }
    b.at((s * (span + gap)) / 2, 0, front, 0, () => balustrade(b, trim, span - gap, open))
    b.at(s * span, 0, front / 2, rightAngle, () => balustrade(b, trim, front, open))
    b.at(
      s * span,
      2.611,
      (front + 0.15) / 2,
      0,
      () => b.box('timber', trim, 0, 0, 0, 0.113, 0.167, front + 0.37),
      0.22,
    )
  }
  b.at(0, -0.68, depth, 0, () => steps(b, 1.704, 0.68, 4, deck))
  // A bucket by the back of the porch, its wire handle tipped over.
  b.at(span - 0.29, 0, 0.38, 0.31, () => {
    b.turn(
      'tin',
      0x948675,
      0,
      0,
      0,
      [
        [0, 0.132],
        [0.26, 0.172],
        [0.265, 0.182],
        [0.286, 0.182],
        [0.286, 0.157],
        [0.074, 0.116],
        [0.074, 0],
      ],
      12,
    )
    b.at(
      0,
      0.229,
      0,
      0,
      () => {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 8,
            c = ((i + 1) * Math.PI) / 8
          b.beam(
            'metal',
            iron,
            [0.18 * Math.cos(a), 0.17 * Math.sin(a), 0],
            [0.18 * Math.cos(c), 0.17 * Math.sin(c), 0],
            0.012,
          )
        }
      },
      0.63,
    )
    b.spot(0, 0, 0.7, 0.7)
  })
  if (style !== 0)
    b.at(-1.89, 0, 0.49, 0.04, () => {
      for (const x of sides)
        for (const z of sides)
          b.box('timber', accent, x * 0.501, 0.224, z * 0.158, 0.071, 0.448, 0.071)
      for (const z of [-0.154, 0, 0.154]) b.dressed('timber', deck, 0, 0.433, z, 1.26, 0.073, 0.147)
      for (const x of sides) b.box('timber', accent, x * 0.501, 0.632, -0.244, 0.066, 0.588, 0.072)
      for (const y of [0.68, 0.861]) b.dressed('timber', deck, 0, y, -0.197, 1.24, 0.147, 0.045)
    })
}

export function camphouse(b: Workshop) {
  const [paint, trim, accent] = b.pick(colours)
  const style = Math.floor(b.random() * 3)
  const roof = b.pick([0x747875, 0x846158, 0x5c6362])
  const w = 6.28,
    d = 6.1,
    floor = 0.68,
    eave = 3.931,
    peak = 6.22
  b.spot(0, 0, w * 1.98, d * 1.98)
  for (const x of [-2.875, 0, 2.875]) for (const z of [-2.82, 0, 2.82]) pier(b, x, z, 0.476)
  b.box('timber', 0x655346, 0, 0.566, 0, w, 0.238, d)
  b.dressed('timber', accent, 0, floor, 0, w + 0.197, 0.126, d + 0.197)
  facades(b, w, d, (width, i) => {
    b.clapboards(paint, width, floor, eave)
    for (const s of sides) {
      upright(b, trim, s * (width / 2 - 0.05), (floor + eave) / 2, 0.028, eave - floor, 0.147, 0.116)
      sash(
        b,
        s * (i % 2 ? 1.49 : 1.91),
        2.147,
        0.88,
        1.36,
        trim,
        false,
        i === 0 && s === 1 ? 1 : undefined,
      )
    }
    if (i % 2 === 0) {
      gableEnd(b, paint, trim, w, eave, peak)
      sash(b, 0, 4.712, 0.824, 1.021, trim)
    } else b.trim('timber', trim, 0, eave - 0.089, 0.051, width, 0.167, 0.119)
    if (i === 0) {
      entrance(b, floor, trim, accent, 'house')
      lamp(b, 0.866, 2.665)
      b.at(0, floor, 0, 0, () => porch(b, trim, accent, style, roof))
      b.spot(0, 1.06, 8.7, 4.8)
    }
  })
  ridge(b, w, d, eave, peak, trim, roof)
  chimney(b, 0.846, -1.09, 5.07, 7.016)
}
