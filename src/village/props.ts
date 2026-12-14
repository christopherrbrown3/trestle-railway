import { dust } from './snow.ts'
import { brass, dark, iron, oak, rightAngle, sides, tint, type Workshop } from './workshop.ts'

export function bench(b: Workshop) {
  b.spot(0, 0, 3.3, 1.42)
  for (const s of sides) {
    const x = s * 0.71
    for (const z of sides) {
      b.beam('metal', iron, [x, 0.035, z * 0.247], [x, 0.437, z * 0.162], 0.061)
      b.box('metal', iron, x, 0.026, z * 0.247, 0.153, 0.052, 0.124)
    }
    b.box('metal', iron, x, 0.397, 0, 0.078, 0.083, 0.594)
    b.beam('metal', iron, [x, 0.332, -0.245], [x, 0.96, -0.31], 0.066)
    b.beam('metal', iron, [x, 0.404, 0.204], [x, 0.653, 0.178], 0.04)
    b.box('metal', iron, x, 0.655, -0.038, 0.063, 0.046, 0.503)
  }
  for (let j = 0; j < 5; j++)
    b.box(
      'fir',
      tint(0xaa613a, 0.92 + b.random() * 0.15),
      0,
      0.465,
      (j - 2) * 0.108,
      1.96,
      0.052,
      0.095,
    )
  for (let j = 0; j < 3; j++)
    b.box(
      'fir',
      tint(0xa76034, 0.98 + b.random() * 0.09),
      0,
      0.638 + j * 0.132,
      -0.229 - j * 0.021,
      1.96,
      0.113,
      0.049,
    )
}

function suitcase(b: Workshop, col: number) {
  b.box('matt', col, 0, 0.196, 0, 0.538, 0.367, 0.199)
  for (const s of sides) {
    b.box('matt', 0x663e28, s * 0.186, 0.199, 0, 0.035, 0.389, 0.212)
    b.box('metal', brass, s * 0.186, 0.317, 0.112, 0.048, 0.064, 0.028)
    b.box('metal', brass, s * 0.085, 0.403, 0, 0.024, 0.069, 0.033)
    for (const h of sides)
      b.box('metal', tint(brass, 0.95), s * 0.248, 0.196 + h * 0.168, 0, 0.056, 0.057, 0.215)
  }
  b.box('matt', dark, 0, 0.443, 0, 0.196, 0.027, 0.043)
  b.panel('matt', 0xe5cfad, 0.055, 0.212, 0.101, 0.106, 0.053)
}

export function luggage(b: Workshop) {
  b.spot(0, 0, 1.48, 0.664)
  b.at(-0.13, 0, 0, 0.09, () => suitcase(b, 0x914636))
  b.at(0.34, 0, 0.019, 1.19, () => suitcase(b, 0xb67a39), 0, 0, 0.82)
}

export function traveler(b: Workshop, porter = false) {
  b.spot(0, 0, 1.05, 0.84)
  const cloth = porter
    ? 0x354761
    : b.pick([0xc6a07c, 0xa35638, 0x4e6a77, 0x6f3840, 0x4c6348, 0xbf883f])
  const skin = b.pick([0xc69070, 0x906249, 0xe4b197, 0xe6bca0, 0xb77c5b])
  const hair = b.pick([0x57392e, 0x30211b, 0xdbc7a7, 0x664a2c])
  const legs = porter ? 0x384653 : b.pick([0x433934, 0x445265, 0x524443, 0x333c42])
  const hat = porter || b.random() > 0.42
  const caseInHand = !porter && b.random() > 0.6
  // A slightly uneven stance and turned head keep the figures from marching in lockstep.
  for (const s of sides) {
    const z = s * 0.048
    b.at(s * 0.094, 0, z, 0.17 * s, () => {
      b.turn(
        'matt',
        0x392d29,
        0,
        0,
        0.037,
        [
          [0, 0.064],
          [0.065, 0.073],
          [0.116, 0.044],
          [0.125, 0],
        ],
        7,
        1.74,
      )
      b.turn(
        'matt',
        legs,
        0,
        0,
        0,
        [
          [0.075, 0.075],
          [0.188, 0.071],
          [0.399, 0.084],
          [0.571, 0.076],
          [0.798, 0.074],
        ],
        7,
        1.18,
      )
    })
    const raised = porter && s === -1
    b.at(
      s * 0.184,
      1.325,
      0,
      0,
      () => {
        b.turn(
          'matt',
          cloth,
          0,
          0,
          0,
          [
            [-0.318, 0.059],
            [-0.138, 0.078],
            [0.018, 0.073],
            [0.085, 0],
          ],
          7,
        )
        b.at(
          0,
          -0.293,
          0,
          0,
          () => {
            b.turn(
              'matt',
              cloth,
              0,
              0,
              0,
              [
                [-0.253, 0.058],
                [-0.096, 0.069],
                [0.016, 0.063],
                [0.071, 0],
              ],
              7,
            )
            b.turn(
              'matt',
              skin,
              0,
              -0.246,
              0,
              [
                [-0.129, 0],
                [-0.084, 0.047],
                [-0.011, 0.045],
              ],
              6,
              1.19,
            )
          },
          raised ? -1.54 : -0.33,
        )
      },
      raised ? -0.43 : 0.067,
      s * 0.179,
    )
  }
  if (caseInHand) b.at(0.31, 0.367, 0.014, rightAngle, () => suitcase(b, 0x905132), 0, 0, 0.846)
  b.turn(
    'matt',
    cloth,
    0,
    0,
    0,
    [
      [0.75, 0],
      [0.755, 0.241],
      [0.87, 0.233],
      [1.059, 0.188],
      [1.305, 0.216],
      [1.383, 0.163],
      [1.439, 0.081],
    ],
    9,
    0.716,
  )
  b.box('matt', tint(cloth, 0.74), 0, 1.109, 0.142, 0.016, 0.492, 0.014)
  for (let j = 0; j < 3; j++)
    b.box('metal', brass, 0.018, 0.972 + 0.128 * j, 0.154, 0.017, 0.017, 0.015)
  b.at(0, 1.425, 0.014, b.random() * 0.83 - 0.41, () => {
    b.turn(
      'matt',
      skin,
      0,
      0,
      0,
      [
        [-0.03, 0.068],
        [0.075, 0.065],
        [0.107, 0.092],
        [0.219, 0.11],
        [0.264, 0.078],
      ],
      9,
      1.051,
    )
    b.turn(
      'matt',
      hair,
      0,
      0,
      -0.018,
      [
        [0.189, 0.109],
        [0.251, 0.104],
        [0.289, 0.071],
        [0.301, 0],
      ],
      10,
      1.14,
    )
    b.turn(
      'matt',
      skin,
      0,
      0.132,
      0.102,
      [
        [-0.011, 0.021],
        [0.055, 0],
      ],
      5,
    )
    for (const side of sides) {
      b.box('matt', 0x493326, side * 0.041, 0.174, 0.104, 0.019, 0.009, 0.008)
      b.turn(
        'matt',
        skin,
        side * 0.103,
        0.139,
        -0.003,
        [
          [-0.031, 0],
          [0.001, 0.019],
          [0.026, 0],
        ],
        6,
      )
    }
    if (b.winter && !porter) {
      const wool = b.pick([0x983721, 0xc9993a, 0x49726d, 0x7c3241, 0xe6d2ac])
      b.turn(
        'matt',
        wool,
        0,
        0,
        -0.006,
        [
          [0.186, 0.124],
          [0.294, 0.112],
          [0.337, 0.046],
          [0.341, 0],
        ],
        10,
        1.054,
      )
      b.post('matt', tint(wool, 1.21), 0, 0.184, -0.005, 0.047, 0.134, 10)
      b.post('matt', 0xf0dcc3, 0, 0.203, -0.005, 0.011, 0.136, 10)
    } else if (hat) {
      const felt = porter ? 0x252e39 : 0xa5825c
      b.post('matt', felt, 0, 0.211, 0.019, 0.025, porter ? 0.128 : 0.154, 11)
      b.turn(
        'matt',
        felt,
        0,
        0,
        0,
        [
          [0.224, 0.115],
          [0.306, porter ? 0.131 : 0.09],
          [0.317, 0],
        ],
        11,
      )
      b.post('metal', porter ? brass : dark, 0, 0.235, 0, 0.022, 0.12, 11)
    }
  })
  if (porter) {
    b.panel('metal', brass, 0.079, 1.32, 0.15, 0.072, 0.032)
    b.panel('matt', 0xefdbca, 0, 1.376, 0.129, 0.102, 0.044)
    b.beam('matt', 0xb7a585, [-0.239, 1.46, 0.405], [-0.239, 1.122, 0.405], 0.029)
    b.at(
      -0.239,
      1.448,
      0.405,
      0,
      () => {
        b.post('matt', 0xf2ebdc, 0, 0, 0, 0.025, 0.106, 12)
        b.post('matt', 0x36543e, 0, 0.024, 0, 0.016, 0.065, 12)
      },
      rightAngle,
    )
  } else {
    const scarf = b.pick([0xb95a42, 0xe5bd6b, 0x78382f, 0xd6cbb2])
    b.turn(
      'matt',
      scarf,
      0,
      1.401,
      0.022,
      [
        [-0.034, 0.11],
        [0.012, 0.129],
        [0.072, 0.085],
      ],
      9,
    )
    b.beam('matt', scarf, [0, 1.41, 0.119], [0.092, 1.123, 0.133], 0.058, 0.036)
  }
}

export function pendant(b: Workshop, x: number, y: number, z: number) {
  b.turn(
    'metal',
    iron,
    x,
    y,
    z,
    [
      [-0.042, 0.246],
      [-0.009, 0.246],
      [0.081, 0.111],
      [0.119, 0.057],
      [0.183, 0.052],
    ],
    12,
  )
  b.turn(
    'matt',
    0xddd4bb,
    x,
    y,
    z,
    [
      [-0.046, 0.242],
      [-0.037, 0.044],
    ],
    12,
  )
  b.turn(
    'bulb',
    0xffefcb,
    x,
    y,
    z,
    [
      [-0.186, 0],
      [-0.158, 0.077],
      [-0.091, 0.104],
      [-0.042, 0.079],
    ],
    10,
  )
}

export function lamp(b: Workshop) {
  b.spot(0, 0.83, 4.38, 3.16, true)
  b.spot(0, -0.212, 0.87, 0.87)
  b.turn(
    'metal',
    iron,
    0,
    0,
    -0.212,
    [
      [0, 0.165],
      [0.127, 0.165],
      [0.163, 0.124],
      [0.31, 0.106],
      [0.892, 0.086],
      [0.931, 0.061],
      [3.547, 0.041],
      [3.661, 0.076],
      [3.721, 0],
    ],
    12,
  )
  b.post('metal', brass, 0, 0.871, -0.212, 0.062, 0.088)
  b.beam('metal', iron, [0, 3.512, -0.21], [0, 3.512, 0.314], 0.07)
  b.beam('metal', iron, [0, 3.14, -0.21], [0, 3.501, 0.12], 0.044)
  b.post('metal', iron, 0, 3.331, 0.311, 0.222, 0.042)
  if (b.winter) {
    dust(b, 0, 3.708, -0.212, 0.164, 0.164, 0.068)
    dust(b, 0, 3.542, 0.087, 0.078, 0.559, 0.061)
  }
  pendant(b, 0, 3.256, 0.311)
}

export function fence(b: Workshop) {
  for (const x of [-1.9, 0, 1.9]) {
    b.box('fir', dark, x, 0.453, 0, 0.134, 1.281, 0.136)
    if (b.winter) dust(b, x, 1.11, 0, 0.187, 0.181, 0.079)
    b.box('metal', iron, x, 1.092, 0, 0.142, 0.043, 0.146)
  }
  for (const y of [0.365, 0.842]) b.box('fir', oak, 0, y, 0.083, 4, 0.141, 0.064)
  for (let i = 0; i < 16; i++) {
    const x = (i - 7.5) * 0.248,
      h = 1.04 + b.random() * 0.065
    if (b.winter) dust(b, x, h - 0.002, 0.147, 0.168, 0.085, 0.066)
    b.box(
      'fir',
      tint(0xa4815f, 0.9 + 0.19 * b.random()),
      x,
      h / 2 + 0.055,
      0.147,
      0.144,
      h - 0.115,
      0.055,
    )
  }
}

export function cart(b: Workshop) {
  b.spot(0, 0, 2.97, 1.74)
  for (const s of sides) {
    b.at(
      0,
      0.264,
      s * 0.392,
      0,
      () => {
        b.turn(
          'metal',
          iron,
          0,
          0,
          0,
          [
            [-0.044, 0.225],
            [-0.044, 0.265],
            [0.044, 0.265],
            [0.044, 0.227],
            [-0.044, 0.225],
          ],
          14,
        )
        b.post('metal', brass, 0, -0.07, 0, 0.14, 0.059, 9)
        for (let i = 0; i < 5; i++)
          b.at(0, 0, 0, (i * Math.PI) / 5, () => b.box('metal', iron, 0, 0, 0, 0.487, 0.03, 0.03))
      },
      rightAngle,
    )
    b.beam('fir', dark, [-0.68, 0.387, s * 0.27], [1.12, 0.541, s * 0.27], 0.073)
    b.box('metal', iron, -0.557, 0.197, s * 0.267, 0.057, 0.393, 0.062)
  }
  for (let i = 0; i < 5; i++) b.box('fir', oak, 0, 0.482, (i - 2) * 0.151, 1.47, 0.067, 0.136)
  b.at(0.19, 0.521, 0, 0.15, () => luggage(b))
  for (const z of sides)
    b.turn(
      'metal',
      0xb9b7a8,
      -0.422,
      0.518,
      z * 0.174,
      [
        [0, 0.153],
        [0.342, 0.153],
        [0.413, 0.096],
        [0.486, 0.096],
        [0.495, 0.127],
        [0.532, 0.123],
        [0.549, 0],
      ],
      12,
    )
}
