import { dust, snow, snowSlope } from './snow.ts'
import {
  bone,
  brass,
  dark,
  halfTurn,
  iron,
  oak,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from './workshop.ts'

export const forest = 0x335746
export const cream = 0xf4e4c2

export function facades(
  b: Workshop,
  w: number,
  d: number,
  wall: (width: number, index: number) => void,
) {
  for (let i = 0; i < 4; i++) {
    const yaw = i * rightAngle,
      dist = (i % 2 ? w : d) / 2
    b.at(Math.sin(yaw) * dist, 0, Math.cos(yaw) * dist, yaw, () => wall(i % 2 ? d : w, i))
  }
}

// Buried masonry extends under the terrain, so even an unlevel building pad meets the wall.
export function plaster(b: Workshop, w: number, h: number, paint: number, base = 0.58, foot = 0.55) {
  b.panel('granite', 0xd1c5b4, 0, (base - foot) / 2, 0, w, base + foot, undefined, 0.45, 0.98)
  b.box('matt', 0x9b917f, 0, base + 0.015, 0.025, w + 0.08, 0.09, 0.11)
  b.panel('lime', paint, 0, base + 0.33, 0, w, 0.66, undefined, 0.6, 1)
  const high = h - 0.78
  b.panel('lime', paint, 0, (base + 0.66 + high) / 2, 0, w, high - base - 0.66)
  b.panel('lime', paint, 0, h - 0.39, 0, w, 0.78, undefined, 1, 0.47)
}

export function boarding(b: Workshop, w: number, y0: number, y1: number, col: number) {
  const rows = Math.ceil((y1 - y0) / 0.218)
  const step = (y1 - y0) / rows
  b.panel('fir', tint(col, 0.53), 0, (y0 + y1) / 2, 0, w, y1 - y0)
  for (let j = 0; j < rows; j++) {
    const u = b.random(),
      v = b.random()
    const ao = Math.min(1, 0.54 + 0.15 * (rows - j - 1))
    b.panel(
      'fir',
      tint(col, 0.92 + 0.16 * b.random()),
      0,
      y0 + (j + 0.5) * step,
      0.011,
      w,
      step - 0.012,
      [u, v, u + w / 3.8, v + step / 1.85],
      0.94 * ao,
      0.82 * ao,
    )
  }
  for (const x of sides)
    b.box('fir', tint(col, 0.84), x * (w / 2 - 0.06), (y0 + y1) / 2, 0.072, 0.21, y1 - y0, 0.14)
  b.box('fir', tint(col, 0.78), 0, y0, 0.07, w + 0.24, 0.19, 0.205)
}

export function gable(b: Workshop, w: number, y0: number, peak: number, col: number, wood = true) {
  const f = wood ? 'fir' : 'lime'
  b.face(
    f,
    col,
    [-w / 2, y0, 0],
    [w / 2, y0, 0],
    [0, peak, 0],
    undefined,
    [0, 0, w / 3.8, 0, w / 7.6, (peak - y0) / 2],
    0.83,
    0.49,
  )
  if (!wood) return
  b.box('fir', dark, 0, y0 - 0.087, 0.026, w - 0.076, 0.15, 0.19)
  b.box('fir', oak, 0, (y0 + peak) / 2, 0.075, 0.135, peak - y0, 0.16)
  for (const s of sides) {
    b.beam(
      'fir',
      tint(col, 0.79),
      [0, y0, 0.068],
      [s * w * 0.23, peak - (peak - y0) * 0.47 - 0.088, 0.068],
      0.155,
      0.14,
    )
    for (let j = 1; j <= 2; j++) {
      const x = w * j * 0.117,
        h = (peak - y0) * (1 - (2 * x) / w) - 0.078
      b.box('fir', tint(col, 0.81), s * x, y0 + h / 2, 0.046, 0.105, h, 0.125)
    }
  }
}

export function planter(b: Workshop, x: number, y: number, z: number, w: number) {
  b.box('fir', 0x865337, x, y, z, w, 0.176, 0.25)
  b.box('fir', 0xae744b, x, y + 0.073, z, w + 0.057, 0.064, 0.291)
  for (const s of sides) b.box('metal', iron, x + s * w * 0.34, y - 0.036, z, 0.05, 0.22, 0.27)
  if (b.winter) {
    // Pine cuttings standing in for summer geraniums.
    const n = Math.ceil(w / 0.28)
    for (let j = 0; j < n; j++) {
      const u = x + w * ((j + 0.5) / n - 0.5)
      const v = y + 0.151 + 0.046 * b.random()
      b.turn(
        'matt',
        b.pick([0x254637, 0x345745, 0x203f35]),
        u,
        v,
        z + 0.035,
        [
          [-0.125, 0],
          [-0.017, 0.205],
          [0.068, 0],
        ],
        5,
        0.68,
      )
      if (j % 3 !== 1) dust(b, u, v + 0.038, z + 0.03, 0.306, 0.192, 0.05)
      if (j % 2 === 0)
        b.turn(
          'matt',
          0xac3736,
          u + 0.057,
          v,
          z + 0.166,
          [
            [-0.044, 0],
            [0, 0.044],
            [0.044, 0],
          ],
          4,
        )
    }
    return
  }
  const petals = b.pick([0xb92f33, 0xd94f47, 0xeab8a9, 0xc04c60])
  const n = Math.ceil(w / 0.19)
  for (let j = 0; j < n; j++) {
    const u = x + w * ((j + 0.55) / n - 0.5),
      v = y + 0.116 + b.random() * 0.044,
      d = z + 0.057 * b.random()
    const green = b.pick([0x466029, 0x536d2e, 0x374e23, 0x324721])
    b.turn(
      'matt',
      green,
      u,
      v,
      d,
      [
        [-0.126, 0],
        [-0.01, 0.162],
        [0.123, 0],
      ],
      5,
      0.88,
    )
    for (let k = 0; k < 3; k++) {
      const xx = u + b.random() * 0.19 - 0.095
      const zz = d + 0.06 + b.random() * 0.071
      const yy = v + 0.112 - b.random() * 0.121
      b.turn(
        'matt',
        tint(petals, 0.8 + b.random() * 0.36),
        xx,
        yy,
        zz,
        [
          [-0.058, 0],
          [0, 0.058],
          [0.05, 0],
        ],
        4,
      )
    }
  }
}

export function windowFrame(
  b: Workshop,
  x: number,
  y: number,
  w: number,
  h: number,
  shutter?: number,
  flowers = false,
  frame = bone,
  sheltered = false,
) {
  b.at(x, y, 0, 0, () => {
    const l = w / 2,
      t = h / 2
    b.panel('matt', 0x4b3c2c, 0, 0, 0.022, w + 0.24, h + 0.23)
    b.glass(0, 0, 0.035, w, h)
    b.trim('fir', frame, 0, 0, 0.066, 0.046, h, 0.055)
    b.trim('fir', frame, 0, h * 0.17, 0.073, w, 0.053, 0.055)
    if (h > 1.4) b.trim('fir', frame, 0, -h * 0.166, 0.07, w, 0.038, 0.045)
    for (const s of sides) {
      b.trim('fir', frame, s * (l + 0.036), 0, 0.074, 0.096, h + 0.144, 0.125)
      b.trim('fir', frame, 0, s * (t + 0.036), 0.074, w + 0.158, 0.083, 0.126)
      if (shutter) {
        const a = s * (l * 1.51 + 0.117)
        b.box('fir', shutter, a, 0.01, 0.078, l - 0.043, h + 0.1, 0.07)
        const slats = Math.floor((h - 0.19) / 0.103)
        const dy = (h - 0.167) / slats
        for (let j = 0; j < slats; j++) {
          b.panel(
            'fir',
            tint(shutter, 1.09),
            a,
            -t + 0.081 + dy * (j + 0.5),
            0.115,
            l - 0.135,
            dy - 0.007,
            undefined,
            1.13,
            0.49,
          )
        }
        for (const v of sides) {
          b.panel('metal', iron, a - s * l * 0.235, v * t * 0.77, 0.123, l * 0.57, 0.041)
          b.trim('metal', iron, s * (l + 0.095), v * t * 0.77, 0.14, 0.036, 0.134, 0.044)
        }
      }
    }
    b.box('fir', tint(frame, 0.87), 0, t + 0.104, 0.095, w + 0.306, 0.084, 0.19)
    b.box('matt', tint(frame, 0.78), 0, -t - 0.103, 0.128, w + 0.32, 0.102, 0.3)
    if (b.winter && !flowers && !sheltered) dust(b, 0, -t - 0.055, 0.192, w + 0.24, 0.201, 0.076)
    if (flowers) planter(b, 0, -t - 0.004, 0.315, w + 0.12)
  })
}

export function door(b: Workshop, x: number, w: number, h: number, paint = forest, leaves = 1) {
  b.at(x, 0, 0, 0, () => {
    b.panel('matt', 0x251f1a, 0, h / 2, 0.02, w + 0.29, h + 0.23)
    for (const s of sides)
      b.box('fir', tint(paint, 0.91), s * (w / 2 + 0.065), h / 2, 0.115, 0.128, h + 0.12, 0.19)
    b.box('fir', paint, 0, h + 0.077, 0.104, w + 0.32, 0.158, 0.194)
    b.box('matt', 0x948574, 0, 0.048, 0.189, w + 0.46, 0.096, 0.412)
    b.box('fir', paint, 0, h + 0.187, 0.119, w + 0.455, 0.097, 0.266)
    for (let j = 0; j < leaves; j++) {
      const v = w / leaves,
        u = v * (j - (leaves - 1) / 2)
      b.box('fir', paint, u, h * 0.505, 0.054, v - 0.019, h * 0.985, 0.06)
      b.glass(u, h * 0.673, 0.09, v - 0.196, 0.49 * h, 0)
      for (const s of sides) {
        b.box(
          'fir',
          tint(paint, 1.32),
          u + s * (v / 2 - 0.09),
          h * 0.522,
          0.096,
          0.043,
          h * 0.83,
          0.061,
        )
        b.box('fir', tint(paint, 1.32), u, h * (0.243 + s * 0.151), 0.096, v - 0.138, 0.056, 0.047)
      }
      b.box('fir', tint(paint, 1.26), u, h * 0.796, 0.112, v - 0.159, 0.052, 0.05)
      b.box('fir', tint(paint, 1.26), u, h * 0.664, 0.102, 0.046, h * 0.57, 0.04)
      b.box('fir', tint(paint, 0.77), u, h * 0.251, 0.088, v - 0.327, h * 0.216, 0.03)
      b.box('metal', brass, u, h * 0.064, 0.098, v - 0.115, 0.092, 0.026)
      const handle = u + (j ? -1 : 1) * (v / 2 - 0.135)
      b.box('metal', brass, handle, h * 0.401, 0.13, 0.044, 0.21, 0.085)
      b.box('metal', brass, handle - 0.045, h * 0.43, 0.17, 0.148, 0.042, 0.058)
    }
  })
}

export function pitchedRoof(
  b: Workshop,
  w: number,
  d: number,
  eave: number,
  peak: number,
  tiles: number,
  overhang = 0.73,
  trim = dark,
  snow = true,
) {
  const slope = (2 * (peak - eave)) / d
  const angle = Math.atan(slope),
    run = d / 2 + overhang
  const length = run / Math.cos(angle)
  const width = w + 2 * overhang
  const low = peak - run * slope
  for (const s of sides) {
    b.at(0, peak, 0, s === 1 ? 0 : halfTurn, () => {
      b.at(
        0,
        0,
        0,
        0,
        () => {
          b.box('fir', trim, 0, -0.09, length / 2, width, 0.17, length)
          b.box('tiles', tiles, 0, 0.016, length / 2, width + 0.066, 0.09, length + 0.031)
          for (const sign of sides) {
            b.box(
              'fir',
              trim,
              sign * (width / 2 + 0.045),
              -0.096,
              length / 2,
              0.105,
              0.243,
              length + 0.14,
            )
            b.box(
              'fir',
              tint(trim, 1.32),
              sign * (width / 2 + 0.1),
              -0.144,
              length / 2,
              0.026,
              0.051,
              length + 0.12,
            )
          }
          if (snow) {
            b.box('metal', iron, 0, 0.207, length - 0.52, width - 0.12, 0.046, 0.047)
            for (let x = -width / 2 + 0.2; x < width / 2; x += 1.1) {
              b.box('metal', iron, x, 0.131, length - 0.52, 0.04, 0.195, 0.081)
            }
          }
          const joists = Math.floor((width - 0.52) / 0.65)
          for (let j = 0; j <= joists; j++) {
            const x = (width - 0.52) * (j / joists - 0.5)
            b.box('fir', tint(trim, 1.18), x, -0.242, length - 0.54, 0.118, 0.15, 1.017)
          }
        },
        angle,
      )
    })
    b.at(0, 0, 0, s === 1 ? 0 : halfTurn, () => {
      if (b.winter) snowSlope(b, width + 0.164, run, peak, slope)
      const z = run + 0.067
      b.at(
        -width / 2,
        low - 0.086,
        z,
        0,
        () => {
          b.post('metal', 0x666b63, 0, 0, 0, width, 0.078, 8)
        },
        0,
        -rightAngle,
      )
      const x = w / 2 - 0.24
      if (d > 4) {
        b.beam('metal', 0x69716b, [x, low - 0.1, z], [x, low - 0.49, d / 2 + 0.131], 0.098)
        b.post('metal', 0x666c62, x, 0.025, d / 2 + 0.131, low - 0.51, 0.062)
        for (const y of [low - 0.67, 0.56]) b.post('metal', iron, x, y, d / 2 + 0.131, 0.071, 0.086)
      }
    })
  }
  b.at(
    -width / 2 - 0.098,
    peak + 0.071,
    0,
    0,
    () => {
      b.post('matt', tint(tiles, 0.81), 0, 0, 0, width + 0.196, 0.113, 10)
    },
    0,
    -rightAngle,
  )
}

export function chimney(b: Workshop, x: number, z: number, peak: number, col = cream) {
  b.box('lime', col, x, peak - 0.51, z, 0.683, 2.35, 0.63)
  if (b.winter) dust(b, x, peak + 0.836, z, 0.947, 0.91, 0.109)
  b.box('granite', 0xb1a292, x, peak + 0.535, z, 0.738, 0.412, 0.719)
  b.box('matt', 0x776d63, x, peak + 0.78, z, 0.858, 0.115, 0.839)
  for (const s of sides)
    b.turn(
      'matt',
      0x735042,
      x + s * 0.16,
      peak + 0.82,
      z,
      [
        [0, 0.147],
        [0.33, 0.109],
        [0.35, 0.132],
        [0.403, 0.134],
        [0.407, 0.082],
        [0.287, 0.078],
      ],
      9,
    )
}

export function balcony(b: Workshop, w: number, y: number, d: number, col: number, boxes = true) {
  const rail = y + 1.027
  b.box('fir', col, 0, y, d / 2, w, 0.164, d)
  b.box('fir', tint(col, 1.12), 0, rail, d, w + 0.092, 0.095, 0.138)
  b.box('fir', tint(col, 0.84), 0, y + 0.19, d, w, 0.084, 0.115)
  if (b.winter) b.box('lime', snow, 0, rail + 0.076, d, w + 0.136, 0.064, 0.162)
  const bays = Math.ceil(w / 1.75)
  for (let i = 0; i <= bays; i++) {
    const x = w * (i / bays - 0.5)
    b.box('fir', col, x, y + 0.5, d, 0.143, 1.12, 0.166)
    b.box('fir', tint(col, 0.75), x, y - 0.15, d * 0.5, 0.146, 0.204, d + 0.24)
    if (Math.abs(x) > 0.72) b.beam('fir', col, [x, y - 0.57, 0.076], [x, y - 0.21, d - 0.16], 0.148)
    if (i < bays && i % 2 === 0 && boxes)
      planter(b, x + w / (2 * bays), rail - 0.13, d + 0.18, w / bays - 0.19)
  }
  function splats(length: number) {
    const n = Math.floor(length / 0.183)
    for (let i = 0; i < n; i++) {
      const x = length * ((i + 0.5) / n - 0.5)
      const c = tint(col, 0.95 + 0.13 * b.random())
      b.box('fir', c, x, y + 0.57, 0, 0.116, 0.824, 0.071)
      b.box('fir', tint(c, 1.14), x, y + 0.677, 0, 0.155, 0.149, 0.084)
    }
  }
  b.at(0, 0, d, 0, () => splats(w))
  for (const s of sides)
    b.at((s * w) / 2, 0, d / 2, s * rightAngle, () => {
      b.box('fir', col, 0, rail, 0, d, 0.095, 0.138)
      b.box('fir', col, 0, y + 0.19, 0, d, 0.084, 0.115)
      splats(d)
    })
}
