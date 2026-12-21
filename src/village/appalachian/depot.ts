import { facades } from '../joinery.ts'
import { clock } from '../prints.ts'
import { bench, luggage, pendant } from '../props.ts'
import {
  brass,
  halfTurn,
  iron,
  lettering,
  type Point,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from '../workshop.ts'
import { chimney, entrance, lamp, sash, sill, upright } from './camphouse.ts'

const stone = 0xcebda2
const ivory = 0xffebc2
const pitch = 0x392e28
const wall = 3.6
const edge = 8.9

function board(
  b: Workshop,
  print: 'depot' | 'road' | 'tickets' | 'freight',
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
) {
  b.dressed('timber', pitch, x, y, z, w + 0.08, h + 0.08, 0.093)
  b.panel('signs', 0xfff6de, x, y, z + 0.051, w, h, lettering(print))
  for (const s of sides)
    b.box('metal', brass, x + s * (w / 2 - 0.04), y, z + 0.056, 0.019, 0.021, 0.013)
}

// A cut opening, 24 cm back to the joinery. Keep the running bond continuous
// through the spandrels and turn individual arch bricks around the same centre.
function bay(b: Workshop, brick: number, trim: number, use: 'waiting' | 'entry' | 'freight') {
  const door = use !== 'waiting'
  const half = door ? 1.104 : 0.755
  const base = door ? 0 : 0.832
  const spring = 2.48
  const rise = half * 0.31
  const radius = (half * half + rise * rise) / (2 * rise)
  const angle = Math.asin(half / radius)
  const arc = (a: number, dr: number, z: number): Point => [
    (radius + dr) * Math.sin(a),
    spring + rise - radius + (radius + dr) * Math.cos(a),
    z,
  ]
  const courses = (l: number, r: number, low: number, high: number, shade: number, top: number) =>
    b.panel(
      'brick',
      brick,
      (l + r) / 2,
      (low + high) / 2,
      0,
      r - l,
      high - low,
      [(l + 1.8) / 3.52, low / 3.52, (r + 1.8) / 3.52, high / 3.52],
      shade,
      top,
    )
  for (const s of sides) {
    courses(s < 0 ? -1.8 : half, s < 0 ? -half : 1.8, 0, spring, 0.48, 1)
    const x = half * s
    const front = s > 0 ? -0.27 : 0
    const back = s > 0 ? 0 : -0.27
    b.face(
      'brick',
      brick,
      [x, base, front],
      [x, base, back],
      [x, spring, back],
      [x, spring, front],
      undefined,
      0.51,
      0.64,
    )
  }
  if (!door) courses(-half, half, 0, base, 0.46, 0.82)
  // The top band starts at the spring of the arch. The projecting voussoirs
  // cover the junction between the curve and its surrounding brickwork.
  courses(-1.8, 1.8, spring + rise, 3.52, 1, 0.76)
  for (const s of sides)
    courses(s < 0 ? -1.8 : half, s < 0 ? -half : 1.8, spring, spring + rise, 1, 1)
  courses(-1.8, 1.8, 3.52, 4.56, 0.76, 0.46)
  const n = door ? 21 : 15
  for (let i = 0; i < n; i++) {
    const a = angle * ((2 * i) / n - 1)
    const c = angle * ((2 * (i + 1)) / n - 1)
    const p = arc(a, 0, 0),
      q = arc(c, 0, 0)
    b.face('brick', brick, p, q, [q[0], spring + rise, 0], [p[0], spring + rise, 0])
    b.face('brick', tint(brick, 0.7), arc(a, 0, -0.27), arc(c, 0, -0.27), q, p)
    const key = i === (n - 1) / 2
    const col = key ? stone : tint(brick, 0.84 + b.random() * 0.32)
    const f = key ? 'lime' : 'brick'
    const outer = key ? 0.294 : 0.218
    const z = key ? 0.086 : 0.042
    const gap = 0.004 / radius
    const l = arc(a + gap, -0.014, z),
      r = arc(c - gap, -0.014, z)
    const u = arc(a + gap, outer, z),
      v = arc(c - gap, outer, z)
    b.face(f, col, l, r, v, u, [0.011, 0.01, 0.049, 0.021], 0.78, 1)
    b.face(f, col, u, v, arc(c, outer, 0), arc(a, outer, 0))
    b.face(f, col, p, q, r, l, undefined, 0.48, 0.6)
    // Recessed mortar between the skewbacks and the crown.
    b.face(
      'lime',
      0x9c8975,
      arc(a, 0, 0.012),
      arc(c, 0, 0.012),
      arc(c, 0.217, 0.012),
      arc(a, 0.217, 0.012),
    )
    b.face(
      'timber',
      ivory,
      arc(a, -0.074, -0.134),
      arc(c, -0.074, -0.134),
      arc(c, 0.024, -0.134),
      arc(a, 0.024, -0.134),
    )
  }

  b.panel(
    'timber',
    pitch,
    0,
    (base + spring + rise) / 2,
    -0.267,
    half * 2 + 0.02,
    spring + rise - base,
  )
  b.glass(0, spring + (rise - 0.12) / 2, -0.192, half * 2, rise + 0.18, b.pick([0, 2]), 'panes')
  for (let j = -2; j <= 2; j++)
    b.beam(
      'timber',
      ivory,
      [0, spring - 0.105, -0.16],
      arc(j * angle * 0.35, -0.032, -0.16),
      0.027,
      0.035,
    )
  b.dressed('timber', ivory, 0, spring - 0.109, -0.14, half * 2, 0.11, 0.103, false)
  for (const s of sides) {
    upright(b, ivory, s * (half - 0.052), (spring + base) / 2, -0.151, spring - base, 0.104, 0.095)
    b.dressed('lime', stone, s * (half + 0.098), spring - 0.033, 0.024, 0.304, 0.118, 0.156)
  }
  if (use === 'entry') {
    b.at(0, 0, -0.235, 0, () => entrance(b, 0, ivory, trim, 'store'))
  } else if (use === 'freight') {
    for (let i = 0; i < 16; i++)
      b.box(
        'timber',
        tint(trim, 0.95 + 0.1 * b.random()),
        (i - 7.5) / 8,
        1.16,
        -0.183,
        0.121,
        2.32,
        0.07,
      )
    for (const s of sides) {
      for (const y of [0.16, 1.98]) b.box('timber', trim, s * 0.502, y, -0.101, 0.987, 0.159, 0.083)
      b.beam('timber', trim, [s * 0.94, 0.21, -0.11], [s * 0.087, 1.93, -0.11], 0.136, 0.067)
      b.box('metal', iron, s * 0.117, 1.098, -0.048, 0.046, 0.32, 0.054)
    }
  } else {
    b.glass(0, 1.574, -0.2, 1.344, 1.535, undefined, 'panes')
    for (const s of sides) b.trim('timber', ivory, 0.22 * s, 1.58, -0.177, 0.037, 1.53, 0.038)
    for (const y of [0.874, 1.232, 1.609, 1.98, 2.311])
      b.trim('timber', ivory, 0, y, -0.151, 1.32, y === 1.609 ? 0.081 : 0.039, 0.074)
    b.box('lime', stone, 0, base - 0.041, -0.119, half * 2, 0.112, 0.261)
    sill(b, 0, base, 1.89, stone, true)
  }
}

// Pans taper at the hips. Caps along the four arrises catch the raking light.
function hip(b: Workshop, w: number, d: number, h: number, roof: number, trim: number) {
  const run = d / 2,
    ridge = (w - d) / 2
  // A folded ridge over the joint between two sheets. The two visible
  // slopes close against the roof without a buried underside or end caps.
  function seam(x: number, z: number, length: number, end = false) {
    if (length < 0.02) return
    b.at(x, 0, z, end ? rightAngle : 0, () => {
      const y = (length * h) / run
      for (const s of sides) {
        const l = s < 0 ? -0.023 : 0,
          r = s < 0 ? 0 : 0.023
        const a = s < 0 ? 0 : 0.043,
          c = s < 0 ? 0.043 : 0
        b.face('tin', roof, [l, a, 0], [r, c, 0], [r, c + y, -length], [l, a + y, -length])
      }
    })
  }
  b.dressed('timber', trim, 0, -0.129, 0, w - 0.124, 0.192, d - 0.124)
  b.dressed('timber', ivory, 0, -0.054, 0, w - 0.037, 0.078, d - 0.037)
  for (const s of sides) {
    b.at(0, 0, 0, s === 1 ? 0 : halfTurn, () => {
      b.face(
        'tin',
        roof,
        [-w / 2, 0, run],
        [w / 2, 0, run],
        [ridge, h, 0],
        [-ridge, h, 0],
        [0, 0, w / 4, Math.hypot(run, h) / 4],
        0.78,
        1,
      )
      b.face('tin', roof, [w / 2, 0, run], [w / 2, 0, -run], [ridge, h, 0], undefined, [
        0,
        0,
        d / 4,
        0,
        d / 8,
        h / 4,
      ])
      for (const t of sides) b.beam('tin', roof, [w / 2, 0.012, t * run], [ridge, h + 0.012, 0], 0.09)
      for (let x = 0.25; x < w / 2; x += 0.5) {
        const k = Math.min(1, (w / 2 - x) / run)
        for (const t of sides) seam(x * t, run, k * run)
      }
      for (let z = -run + 0.25; z < run; z += 0.5) {
        const k = run - Math.abs(z)
        seam(w / 2, z, k, true)
      }
    })
  }
  b.dressed('tin', roof, 0, h, 0, ridge * 2 + 0.124, 0.146, 0.183)
}

// The dispatcher can see down both tracks from a projecting, glazed second storey.
function office(b: Workshop, brick: number, trim: number, roof: number) {
  const width = 10.8
  b.at(0, 4.4, 0, 0, () => {
    facades(b, width, 7.24, (w, i) => {
      b.panel('brick', brick, 0, 1.69, 0, w, 3.38, [0, 0, w / 3.52, 3.38 / 3.52], 0.72, 0.88)
      for (const s of sides) {
        if (i % 2 === 0) sash(b, s * 3.623, 1.664, 1.17, 1.827, ivory, true)
        else sash(b, s * 1.82, 2.166, 0.93, 1.13, ivory, true)
      }
      if (i === 2) sash(b, 0, 1.664, 1.17, 1.827, ivory, true)
      for (let x = -w / 2 + 0.18; x < w / 2; x += 0.36)
        b.box('brick', tint(brick, 0.91), x, 3.006, 0.06, 0.184, 0.235, 0.21)
      b.dressed('lime', stone, 0, 3.122, 0.092, w + 0.302, 0.129, 0.218)
    })
    b.at(0, 3.45, 0, 0, () => hip(b, 12, 8.45, 2.075, roof, trim))
    b.at(0, 0, 4.166, 0, () => {
      b.dressed('timber', trim, 0, 0.377, 0, 3.251, 0.52, 1.214)
      b.dressed('lime', stone, 0, 0.644, 0, 3.502, 0.143, 1.346)
      facades(b, 3.25, 1.21, (w, i) => {
        if (i === 2) return
        const count = i === 0 ? 3 : 1
        b.panel('timber', trim, 0, 1.674, 0, w, 2.05)
        for (let j = 0; j < count; j++) {
          const x = (j - (count - 1) / 2) * 1.039
          b.glass(x, 1.693, 0.02, 0.949, 1.802, i ? 0 : 3, 'panes')
          b.trim('timber', ivory, x, 1.694, 0.042, 0.037, 1.804, 0.04)
          for (const y of [0.811, 1.669, 2.192, 2.55])
            b.trim('timber', ivory, x, y, 0.048, 0.965, 0.053, 0.052)
        }
        for (let j = 0; j <= count; j++)
          upright(b, trim, (j - count / 2) * 1.039, 1.679, 0.02, 2.117, 0.113, 0.148)
      })
      b.dressed('timber', trim, 0, 2.666, 0, 3.54, 0.198, 1.445)
      b.at(0, 2.801, 0, 0, () => hip(b, 3.8, 1.64, 0.493, roof, trim))
      board(b, 'road', 0, 0.381, 0.656, 3.12, 0.324)
    })
  })
}

function bracket(b: Workshop, trim: number, free: boolean) {
  upright(b, trim, 0, free ? 2.14 : 3.175, 0.144, free ? 3.95 : 1.888, 0.242, 0.284)
  if (free) {
    b.dressed('lime', stone, 0, 0.242, 0.144, 0.473, 0.54, 0.475)
    b.dressed('lime', stone, 0, 0.523, 0.144, 0.519, 0.094, 0.529)
    for (const s of sides) b.beam('timber', trim, [0, 2.95, 0.144], [s * 1.201, 4.015, 0.144], 0.172)
    b.spot(0, 0.144, 1.45, 1.45)
  }
  for (const y of [2.276, 3.816]) {
    b.dressed('timber', ivory, 0, y, 0.161, 0.324, 0.101, 0.372)
    b.dressed('timber', trim, 0, y + 0.078, 0.162, 0.387, 0.067, 0.403)
  }
  // Paired knee braces support a deep through beam. Small straps and bolt
  // heads are on the outside of the joint, clear of the diagonal timbers.
  b.at(0, 3.855, 2.086, rightAngle, () => {
    b.at(0, 0, 0, 0, () => b.dressed('timber', trim, 0, 0, 0, 4.168, 0.241, 0.218), 0, 0.146)
    for (const s of sides) {
      b.at(
        0.59,
        -0.769,
        s * 0.119,
        0,
        () => b.dressed('timber', trim, 0, 0, 0, 3.006, 0.185, 0.09),
        0,
        -0.414,
      )
      b.box('metal', iron, 1.005, -0.451, s * 0.168, 0.151, 1.161, 0.024)
      for (const [x, y] of [
        [1.827, -1.302],
        [1.006, -0.948],
        [-0.639, -0.23],
      ])
        b.box('metal', brass, x, y, s * 0.182, 0.063, 0.063, 0.05)
    }
    b.beam('timber', trim, [1.799, -0.273, 0], [0.719, -0.722, 0], 0.137, 0.147)
  })
  b.dressed('timber', trim, 0, 3.494, 3.376, 0.404, 0.119, 0.453)
}

function canopy(b: Workshop, trim: number, roof: number) {
  b.at(0, 0, wall, 0, () => {
    b.at(0, 4.395, -0.12, 0, () => b.tinRoof(roof, 35.96, 4.343, 0.638))
    // The boarded soffit runs the length of the shed roof. Vary the boards
    // under the eave so the reflected light breaks across their tongues.
    for (let j = 0; j < 21; j++) {
      const z = 0.012 + j * 0.205
      b.at(
        0,
        4.232 - z * 0.147,
        z,
        0,
        () =>
          b.box('timber', tint(0xe3ceaa, 0.918 + b.random() * 0.1), 0, 0, 0, 35.904, 0.061, 0.203),
        0.146,
      )
    }
    for (let j = -9; j <= 9; j++)
      b.at(j * 1.8, 3.906, 2.12, 0, () => b.box('timber', trim, 0, 0, 0, 0.125, 0.153, 4.118), 0.146)
    b.dressed('timber', trim, 0, 4.014, 0.197, 35.941, 0.248, 0.304)
    b.dressed('timber', trim, 0, 3.604, 3.355, 35.926, 0.26, 0.245)
    b.dressed('timber', trim, 0, 3.585, 4.149, 36, 0.316, 0.182)
    b.dressed('timber', ivory, 0, 3.471, 4.23, 35.988, 0.061, 0.05)
    b.dressed('tin', iron, 0, 3.708, 4.289, 35.946, 0.116, 0.114)
    // Hang the lights to one side of each bay so the door signs stay legible.
    b.box('timber', trim, 0, 3.843, 2.111, 35.83, 0.12, 0.139)
    for (let j = -4; j <= 4; j++) {
      const x = j * 3.6 + 1.06
      b.box('metal', iron, x, 3.49, 2.111, 0.044, 0.808, 0.044)
      pendant(b, x, 2.996, 2.111)
      b.spot(x, 2.111, 4.94, 4.21, true)
    }
    for (const s of sides) {
      for (let j = 0; j < 5; j++) b.at(s * (1.8 + j * 3.6), 0, 0, 0, () => bracket(b, trim, j === 4))
      const x = s * 16.2
      b.post('tin', iron, x, 0.008, 4.249, 3.689, 0.068)
      b.dressed('lime', stone, x, 0.118, 4.249, 0.28, 0.258, 0.281)
      for (const y of [0.512, 2.901, 3.386]) b.box('tin', brass, x, y, 4.249, 0.164, 0.054, 0.164)
      for (const dx of sides)
        b.post('metal', iron, s * 11.17 + dx * 1.141, 2.883, 3.368, 0.636, 0.023, 6)
      board(b, 'depot', s * 11.17, 2.898, 3.368, 2.965, 0.552)
    }
    board(b, 'depot', 0, 3.197, 4.255, 3.929, 0.722)
    b.post('metal', iron, 4.571, 2.95, 3.32, 0.622, 0.052)
    for (const s of sides)
      b.at(4.571, 2.924, 3.32, s * rightAngle, () => clock(b, 0, 0, -0.014, 0.397))
  })
}

function platform(b: Workshop) {
  b.box('granite', 0xa99580, 0, -0.645, 5.88, 36, 1.092, 5.878)
  b.box('flags', 0xb69a80, 0, -0.049, 5.744, 35.983, 0.112, 5.59)
  for (let j = 0; j < 36; j++) {
    const x = j - 17.5
    b.dressed(
      'lime',
      tint(0xe2d4ba, 0.89 + b.random() * 0.117),
      x,
      -0.069,
      edge - 0.202,
      0.992,
      0.164,
      0.404,
    )
    b.box('lime', 0xd5be91, x, 0.009, 8.334, 0.989, 0.008, 0.087)
    if (j < 35) b.panel('shadow', pitch, x + 0.5, -0.337, 8.823, 0.154, 0.526, [0, 0, 1, 0.45])
  }
  b.spot(0, 3.95, 32, 3.81)
}

export function depot(b: Workshop) {
  const brick = tint(0xa46048, 0.93 + b.random() * 0.123)
  const roof = b.pick([0x63706a, 0x665e55, 0x605d56, 0x596261])
  const trim = b.pick([0x52705e, 0x76503e, 0x4d6a62, 0x616c54])
  b.box('granite', 0xa99580, 0, -0.59, 0, 25.508, 1.172, 7.506)
  platform(b)
  facades(b, 25.2, 7.2, (w, i) => {
    for (let j = 0; j < Math.round(w / 3.6); j++) {
      const x = (j + 0.5) * 3.6 - w / 2
      const use =
        Math.abs(x) < 0.1 ? 'entry' : Math.abs(x - 7.2) < 0.1 && i === 0 ? 'freight' : 'waiting'
      b.at(x, 0, 0, 0, () => bay(b, brick, trim, use))
      if (i === 0 && use !== 'waiting')
        board(b, use === 'entry' ? 'tickets' : 'freight', x, 3.237, 0.058, 1.578, 0.318)
    }
    b.dressed('lime', stone, 0, 4.189, 0.046, w + 0.148, 0.144, 0.173)
    for (const s of sides) {
      if (i === 0) lamp(b, s * 1.312, 2.186)
      if (i === 2) {
        b.post('tin', iron, s * 11.98, -0.936, 0.16, 5.418, 0.065)
        lamp(b, s * 1.46, 2.186)
      }
    }
  })
  for (const s of sides) {
    for (const t of sides) {
      const x = 12.473 * s,
        z = 3.47 * t
      b.box('brick', tint(brick, 0.91), x, 2.197, z, 0.466, 4.483, 0.468)
      for (const y of [0.211, 3.982, 4.305]) b.dressed('lime', stone, x, y, z, 0.535, 0.172, 0.542)
    }
    chimney(b, s * 8.64, -0.562, 5.058, 7.423)
    b.at(s * 3.604, 0.007, 4.572, 0, () => bench(b))
    b.at(s * 7.213, 0, 3.593, 0, () => b.spot(0, 0.451, 5, 1.93))
  }
  const side = b.pick(sides)
  b.at(side * 2.112, 0.007, 5.028, -0.153, () => luggage(b))
  for (let i = 0; i < 5; i++)
    b.dressed('lime', stone, 0, -0.122 - i * 0.181, -3.79 - i * 0.314, 2.586, 0.226, 0.33)
  b.at(0, 4.567, 0, 0, () => hip(b, 26.449, 8.356, 1.623, roof, trim))
  office(b, brick, trim, roof)
  canopy(b, trim, roof)
}
