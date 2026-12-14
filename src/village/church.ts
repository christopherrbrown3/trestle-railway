import { facades, gable, pitchedRoof, plaster } from './joinery.ts'
import { clock } from './prints.ts'
import { dust, snow } from './snow.ts'
import {
  bone,
  brass,
  dark,
  iron,
  oak,
  type Point,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from './workshop.ts'

const lime = 0xfff7e2
const stone = 0xd2c3aa
const copper = 0x52756e

// A masonry arch with a recessed fanlight. The ring is assembled from individually tinted stones.
function arch(
  b: Workshop,
  x: number,
  base: number,
  h: number,
  r: number,
  kind: 'window' | 'portal' | 'belfry',
) {
  const border = kind === 'portal' ? 0.218 : 0.134
  const panel = kind === 'portal' ? 0x63422e : 0x283436
  const stages = 15
  const arc = (a: number, radius: number, z: number): Point => [
    x + Math.cos(a) * radius,
    base + h + Math.sin(a) * radius,
    z,
  ]
  b.panel('matt', panel, x, base + h / 2, 0.036, r * 2, h)
  for (let i = 0; i < stages; i++) {
    const a = (Math.PI * i) / stages,
      c = (Math.PI * (i + 1)) / stages
    const outer = r + border + (i === 7 ? 0.042 : 0),
      col = tint(stone, 0.902 + 0.133 * b.random())
    const p = arc(a, r, 0.153),
      q = arc(a, outer, 0.153),
      u = arc(c, outer, 0.153),
      v = arc(c, r, 0.153)
    b.face('matt', panel, [x, base + h, 0.035], arc(a, r, 0.035), arc(c, r, 0.035))
    b.face('lime', col, p, q, u, v)
    b.face('lime', col, p, v, arc(c, r, 0.006), arc(a, r, 0.006))
    b.face('lime', col, u, q, arc(a, outer, 0.006), arc(c, outer, 0.006))
  }
  for (const s of sides) {
    const edge = x + s * (r + border / 2)
    b.box('lime', stone, edge, base + h / 2, 0.076, border, h, 0.154)
    b.box('lime', bone, edge, base + h - 0.054, 0.097, border + 0.09, 0.12, 0.197)
    b.box('granite', bone, edge, base + 0.119, 0.092, border + 0.064, 0.238, 0.188)
  }
  b.box('lime', bone, x, base - 0.013, 0.083, 2 * r + 0.469, 0.151, 0.214)
  if (b.winter && kind !== 'portal') dust(b, x, base + 0.061, 0.128, 2 * r + 0.486, 0.158, 0.083)
  if (kind === 'window') {
    for (const s of sides) {
      b.glass(x + s * r * 0.491, base + h / 2, 0.049, r * 0.852, h - 0.081, 3)
      b.beam(
        'metal',
        iron,
        [x, base + h, 0.081],
        [x + s * r * 0.653, base + h + r * 0.742, 0.081],
        0.037,
      )
    }
    b.box('metal', dark, x, base + (h + r) / 2, 0.08, 0.059, h + r, 0.091)
    for (let j = 1; j <= 4; j++)
      b.box('metal', iron, x, base + (j * h) / 4, 0.081, r * 2, 0.033, 0.036)
  } else if (kind === 'belfry') {
    for (let j = 0; j < 11; j++) {
      const dy = ((j + 0.5) * (h + r)) / 11
      const l = Math.sqrt(r * r - Math.max(0, dy - h) ** 2)
      b.at(x, base + dy, 0.081, 0, () => b.box('fir', dark, 0, 0, 0, l * 1.96, 0.113, 0.105), 0.384)
    }
  } else {
    for (const s of sides) {
      for (let j = 0; j < 6; j++)
        b.box(
          'fir',
          tint(oak, 0.84 + 0.22 * b.random()),
          x + (s * r * (j + 0.5)) / 6,
          base + h / 2,
          0.059,
          r / 6 - 0.012,
          h,
          0.033,
        )
      b.box('metal', brass, x + s * 0.116, base + 1.104, 0.135, 0.042, 0.239, 0.057)
      for (const t of [0.438, 1.709]) {
        b.box('metal', iron, x + s * r * 0.73, base + t, 0.094, r * 0.526, 0.063, 0.041)
        b.box('metal', iron, x + s * r * 0.476, base + t, 0.096, 0.063, 0.185, 0.043)
      }
    }
    b.box('metal', dark, x, base + h, 0.071, r * 2, 0.098, 0.083)
    for (let j = 1; j <= 7; j++)
      b.beam('metal', brass, [x, base + h, 0.071], arc((j * Math.PI) / 8, r, 0.071), 0.026)
  }
}

function oculus(b: Workshop, x: number, y: number, r: number) {
  b.at(
    x,
    y,
    0.061,
    0,
    () => {
      b.post('lime', stone, 0, 0, 0, 0.127, r, 24)
      b.post('metal', dark, 0, 0.124, 0, 0.051, r * 0.839, 24)
      b.post('matt', 0x3c505c, 0, 0.169, 0, 0.021, r * 0.751, 24)
      for (let j = 0; j < 6; j++)
        b.at(0, 0, 0, (j * Math.PI) / 6, () =>
          b.box('metal', brass, 0, 0.197, 0, r * 1.547, 0.047, 0.038),
        )
      b.post('metal', brass, 0, 0.193, 0, 0.048, r * 0.175, 12)
    },
    rightAngle,
  )
}

function steeple(b: Workshop) {
  const side = 3.52
  facades(b, side, side, (w) => {
    plaster(b, w, 15.16, lime, 0.986)
    for (const s of sides) {
      b.box('lime', 0xe6d8bf, s * (side / 2 - 0.119), 8.042, 0.044, 0.282, 14.212, 0.112)
      for (const y of [1.47, 6.386, 9.496, 12.174])
        b.box('lime', stone, s * (side / 2 - 0.107), y, 0.067, 0.373, 0.269, 0.174)
    }
    for (const y of [6.734, 9.911, 12.494, 14.867])
      b.box('lime', stone, 0, y, 0.073, side + 0.29, 0.139, 0.239)
    for (const y of [2.974, 5.016, 8.026]) arch(b, 0, y, 0.708, 0.179, 'window')
    clock(b, 0, 11.214, 0.049, 1.025, true)
    for (const s of sides) arch(b, s * 0.597, 12.947, 0.994, 0.372, 'belfry')
  })
  b.box('matt', 0x6b675b, 0, 15.066, 0, 4.043, 0.161, 4.043)
  // A hipped skirt carries eight folded copper faces. Raised seams catch the light at a distance.
  for (let i = 0; i < 4; i++) {
    b.at(0, 0, 0, i * rightAngle, () => {
      b.face(
        'metal',
        copper,
        [-2.173, 15.138, 2.173],
        [2.173, 15.138, 2.173],
        [1.204, 15.829, 1.204],
        [-1.204, 15.829, 1.204],
      )
      if (b.winter) {
        b.face(
          'lime',
          snow,
          [-2.188, 15.296, 2.188],
          [2.188, 15.296, 2.188],
          [1.287, 15.953, 1.287],
          [-1.287, 15.953, 1.287],
        )
        b.panel('lime', 0xc8dce8, 0, 15.211, 2.188, 4.376, 0.171)
      }
      b.beam('metal', 0x738a76, [2.167, 15.176, 2.167], [1.198, 15.852, 1.198], 0.062)
    })
  }
  b.box('metal', 0x3a554c, 0, 15.794, 0, 2.687, 0.164, 2.687)
  const sections: [number, number][] = [
    [15.818, 1.681],
    [16.269, 1.439],
    [17.582, 0.974],
    [22.876, 0.149],
    [23.147, 0.057],
  ]
  b.at(0, 0, 0, Math.PI / 8, () => {
    b.turn('metal', copper, 0, 0, 0, sections, 8)
    for (let i = 0; i < 8; i++) {
      b.at(0, 0, 0, (i * Math.PI) / 4, () => {
        for (let j = 1; j < sections.length; j++) {
          const [a, r] = sections[j - 1],
            [c, s] = sections[j]
          b.beam('metal', 0x708f82, [0, a, r], [0, c, s], 0.043)
        }
      })
    }
  })
  b.post('metal', brass, 0, 22.957, 0, 1.862, 0.046, 9)
  b.turn(
    'metal',
    brass,
    0,
    23.316,
    0,
    [
      [-0.27, 0.041],
      [-0.158, 0.201],
      [0, 0.256],
      [0.154, 0.194],
      [0.26, 0.023],
    ],
    12,
  )
  b.box('metal', brass, 0, 24.312, 0, 0.859, 0.078, 0.085)
  b.box('metal', brass, 0, 24.312, 0, 0.085, 0.078, 0.859)
}

export function church(b: Workshop) {
  const w = 7.389,
    d = 12.296,
    eave = 6.512,
    peak = 9.576
  b.at(-0.946, 0, -0.903, 0, () => {
    facades(b, w, d, (width, i) => {
      plaster(b, width, eave, lime, 0.748)
      b.box('lime', stone, 0, eave - 0.156, 0.078, width + 0.219, 0.214, 0.222)
      if (i % 2) {
        for (let j = 0; j < 4; j++) {
          if (i === 1 && j === 0) continue
          arch(b, (j - 1.5) * 2.809, 2.218, 2.212, 0.561, 'window')
        }
        for (let j = 0; j < 5; j++) {
          const x = (j - 2) * 2.809
          b.box('lime', 0xe3d3ba, x, 2.962, 0.11, 0.405, 5.89, 0.243)
          b.box('granite', bone, x, 0.389, 0.151, 0.554, 1.183, 0.325)
          b.box('lime', bone, x, 5.862, 0.139, 0.476, 0.42, 0.314)
        }
      } else {
        gable(b, width, eave, peak, lime, false)
        oculus(b, 0, 7.243, 0.738)
        if (i === 0) {
          b.at(0, 0, 0.102, 0, () => arch(b, -0.337, 0.114, 2.276, 1.023, 'portal'))
          b.box('flags', bone, -0.337, 0.042, 0.386, 2.937, 0.144, 0.805)
          arch(b, -2.613, 2.139, 1.456, 0.353, 'window')
          b.box('metal', brass, -0.356, 5.027, 0.09, 0.085, 1.605, 0.093)
          b.box('metal', brass, -0.356, 5.262, 0.09, 1.001, 0.09, 0.097)
        } else for (const x of [-2.134, 0, 2.134]) arch(b, x, 2.066, 2.363, 0.581, 'window')
      }
    })
    b.at(0, 0, 0, rightAngle, () => pitchedRoof(b, d, w, eave, peak, 0x655c57, 0.589, dark, false))
  })
  b.at(3.091, 0, 4.471, 0, () => steeple(b))
}
