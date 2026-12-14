import { festoon, firTree, skis, wreath } from './festive.ts'
import { sign } from './prints.ts'
import { traveler } from './props.ts'
import { snowSlope } from './snow.ts'
import { bone, brass, dark, iron, oak, sides, tint, type Workshop } from './workshop.ts'

// Steam-bent runners and five narrow ash slats.
function sled(b: Workshop) {
  const paint = 0x8f3227
  b.spot(0, 0, 2.414, 1.029)
  for (const s of sides) {
    const z = s * 0.197
    b.box('fir', paint, -0.09, 0.039, z, 1.103, 0.068, 0.051)
    b.box('metal', iron, -0.09, 0.006, z, 1.104, 0.012, 0.05)
    b.beam('fir', paint, [0.455, 0.039, z], [0.625, 0.149, z], 0.06, 0.051)
    b.beam('fir', paint, [0.625, 0.149, z], [0.677, 0.331, z], 0.06, 0.051)
    for (const i of sides)
      b.beam('fir', oak, [i * 0.361, 0.049, z], [i * 0.278, 0.302, z], 0.055, 0.043)
    b.box('fir', oak, s * 0.287, 0.287, 0, 0.053, 0.052, 0.439)
    b.beam('matt', 0xbda880, [0.669, 0.293, z], [0.14, 0.362, z * 0.207], 0.017)
  }
  b.box('fir', paint, 0.669, 0.303, 0, 0.056, 0.048, 0.438)
  for (let i = -2; i <= 2; i++) b.box('fir', 0xe2ae6c, -0.052, 0.329, i * 0.088, 1.046, 0.032, 0.077)
}

function roaster(b: Workshop) {
  b.turn(
    'metal',
    iron,
    0,
    0,
    0,
    [
      [0, 0.175],
      [0.037, 0.202],
      [0.215, 0.185],
      [0.256, 0.237],
      [0.31, 0.236],
      [0.31, 0.222],
      [0.276, 0.22],
      [0.276, 0],
    ],
    14,
  )
  b.post('metal', brass, 0, 0.047, 0, 0.019, 0.202, 14)
  for (let j = -3; j <= 3; j++)
    b.at(0, 0, 0, j * 0.368, () => b.panel('bulb', 0xf68429, 0, 0.132, 0.199, 0.033, 0.087))
  for (let j = 0; j < 26; j++) {
    const r = 0.032 * Math.sqrt(j),
      a = j * 2.4
    const x = Math.sin(a) * r,
      z = Math.cos(a) * r,
      y = 0.354 - r * 0.341
    b.turn(
      'matt',
      b.pick([0x9e4923, 0x683816, 0x763c23, 0xb26036]),
      x,
      y,
      z,
      [
        [-0.035, 0],
        [0, 0.039],
        [0.021, 0.026],
        [0.035, 0],
      ],
      5,
    )
    if (j % 3 === 1) b.box('matt', 0xe7bd77, x, y + 0.028, z, 0.036, 0.008, 0.011)
  }
  for (const s of sides) b.box('fir', dark, s * 0.262, 0.252, 0, 0.119, 0.032, 0.046)
}

function urn(b: Workshop) {
  b.turn(
    'metal',
    0xb16a3a,
    0,
    0,
    0,
    [
      [0, 0.149],
      [0.043, 0.145],
      [0.089, 0.117],
      [0.177, 0.164],
      [0.373, 0.149],
      [0.401, 0.127],
      [0.422, 0.166],
      [0.481, 0.057],
      [0.481, 0],
    ],
    13,
  )
  b.post('metal', brass, 0, 0.41, 0, 0.023, 0.173, 13)
  b.post('fir', dark, 0, 0.479, 0, 0.043, 0.036, 8)
  b.box('metal', brass, 0, 0.134, 0.212, 0.027, 0.027, 0.151)
  b.post('metal', brass, 0, 0.078, 0.267, 0.111, 0.017, 7)
  b.box('fir', dark, 0, 0.203, 0.267, 0.081, 0.032, 0.028)
  for (const s of sides) b.box('fir', dark, s * 0.189, 0.346, 0, 0.104, 0.047, 0.054)
}

function stall(b: Workshop) {
  b.spot(0, 0.49, 4.25, 2.13)
  b.spot(0, 0.631, 4.361, 2.346, true)
  // Counter, apron boards, metal corner shoes and a shallow roof under the balcony.
  b.box('fir', dark, 0, 0.465, 0.301, 2.913, 0.931, 0.477)
  for (let j = -7; j <= 7; j++)
    b.box('fir', tint(oak, 0.94 + 0.3 * b.random()), j * 0.187, 0.458, 0.552, 0.179, 0.913, 0.044)
  for (const h of [0.119, 0.806]) b.box('fir', 0x55362d, 0, h, 0.579, 2.851, 0.083, 0.058)
  for (const s of sides) {
    b.box('fir', dark, s * 1.433, 1.173, 0.545, 0.146, 2.348, 0.142)
    b.box('metal', iron, s * 1.433, 0.088, 0.545, 0.164, 0.176, 0.159)
    b.beam('fir', oak, [s * 1.428, 1.674, 0.533], [s * 1.011, 2.169, 0.533], 0.081, 0.085)
  }
  b.box('fir', 0xbd8c56, 0, 0.947, 0.331, 3.121, 0.085, 0.694)
  b.box('fir', dark, 0, 2.238, 0.585, 3.287, 0.211, 0.157)
  b.at(
    0,
    2.407,
    0,
    0,
    () => {
      b.box('fir', oak, 0, 0, 0, 3.292, 0.134, 1.392)
      for (let j = -5; j <= 5; j++) b.box('fir', dark, j * 0.312, -0.083, 0, 0.072, 0.068, 1.426)
      b.at(0, 0, -0.696, 0, () => snowSlope(b, 3.327, 1.392, 0.064, 0))
    },
    0.165,
  )
  sign(b, 'stop', 0, 2.172, 0.663, 1.957, brass)
  festoon(b, 0, 1.971, 0.675, 2.842, 2, 0.097, 0.034)
  b.at(-0.891, 0.992, 0.354, 0, () => roaster(b))
  b.at(0.946, 0.992, 0.224, -0.21, () => urn(b))
  b.at(-0.082, 0, -0.191, -0.15, () => traveler(b))
  for (let j = 0; j < 4; j++) {
    const x = 0.076 + 0.143 * j
    b.post('matt', j % 2 ? bone : 0xa43f32, x, 0.991, 0.529, 0.113, 0.052, 8)
    b.post('matt', 0x673024, x, 1.104, 0.529, 0.004, 0.043, 8)
    b.box('matt', bone, x + 0.056, 1.043, 0.529, 0.033, 0.052, 0.019)
  }
  for (const s of sides) b.at(s * 0.852, 0.457, 0.645, 0, () => wreath(b, 0, 0, 0), 0, 0, 0.576)
}

export function market(b: Workshop) {
  festoon(b, 0, 4.421, 1.272, 10.461, 4, 0.178, 0.035)
  b.at(3.77, 0.071, 0.896, 0, () => stall(b))
  b.at(-4.637, 0.071, 0.923, 0, () => firTree(b), 0, 0, 1.138)
  b.at(-3.224, 0.071, 0.926, -0.22, () => sled(b))
  b.at(-2.396, 0.071, 0.426, -0.102, () => skis(b))
}
