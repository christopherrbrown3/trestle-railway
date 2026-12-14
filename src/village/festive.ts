import { dust, snow } from './snow.ts'
import { brass, dark, iron, type Point, sides, tint, type Workshop } from './workshop.ts'

const red = 0xb63530
const copper = 0xd78a46
const pine = 0x214432

// Painted glass beads sit on a thin dark wire. Only the little pools of light fade at dusk.
function bead(b: Workshop, x: number, y: number, z: number, r: number, lit: boolean) {
  b.turn(
    lit ? 'bulb' : 'metal',
    lit ? 0xffdfaa : b.pick([red, copper]),
    x,
    y,
    z,
    [
      [-1.21 * r, 0],
      [-0.23 * r, r],
      [0.79 * r, r * 0.63],
      [1.08 * r, 0],
    ],
    5,
  )
  if (lit) b.panel('glow', 0xffaf51, x, y, z + r * 0.78, r * 11, r * 11, [0, 0, 1, 1])
}

export function festoon(
  b: Workshop,
  x: number,
  y: number,
  z: number,
  width: number,
  spans: number,
  sag: number,
  radius = 0.043,
) {
  const span = width / spans
  const steps = Math.max(5, Math.round(span / 0.315))
  const height = (u: number) => y - 4 * u * (1 - u) * sag
  for (let i = 0; i < spans; i++) {
    const left = x - width / 2 + i * span
    for (let j = 0; j < steps; j++) {
      const u = j / steps,
        v = (j + 1) / steps,
        a = left + span * u,
        c = left + span * v
      const m = (c + a) / 2,
        bottom = height((u + v) / 2)
      b.beam('matt', 0x24342e, [a, height(u), z], [c, height(v), z], 0.018)
      b.panel('matt', iron, m, bottom - 0.019, z, 0.036, 0.052)
      bead(b, m, bottom - 0.037 - radius * 0.84, z, radius, true)
    }
  }
}

// Fir sprays overlap around the ring. A tied red ribbon hangs at its foot.
export function wreath(b: Workshop, x: number, y: number, z: number) {
  for (let i = 0; i < 15; i++) {
    const a = (i * 2 * Math.PI) / 15
    const u = x + Math.cos(a) * 0.369,
      v = y + Math.sin(a) * 0.369
    b.at(
      u,
      v,
      z,
      0,
      () => {
        b.turn(
          'matt',
          tint(pine, 0.92 + b.random() * 0.41),
          0,
          0,
          0,
          [
            [-0.178, 0],
            [-0.023, 0.121],
            [0.122, 0.063],
            [0.172, 0],
          ],
          5,
          0.806,
        )
        if (i % 3 === 0) bead(b, 0, 0, 0.103, 0.052, false)
      },
      0,
      a - 0.28,
    )
  }
  for (const s of sides) {
    b.beam(
      'matt',
      red,
      [x, y - 0.348, z + 0.119],
      [x + s * 0.153, y - 0.619, z + 0.125],
      0.081,
      0.022,
    )
    b.face(
      'matt',
      red,
      [x, y - 0.377, z + 0.162],
      [x + s * 0.201, y - 0.378 - s * 0.096, z + 0.091],
      [x + s * 0.182, y - 0.378 + s * 0.096, z + 0.091],
    )
  }
  b.box('matt', 0x931e26, x, y - 0.376, z + 0.146, 0.094, 0.093, 0.059)
}

export function firTree(b: Workshop) {
  // A hoop-bound tub sits just clear of the passenger path.
  b.spot(0, 0, 1.49, 1.33)
  b.spot(0, 0, 1.98, 1.67, true)
  b.turn(
    'fir',
    0x985d36,
    0,
    0,
    0,
    [
      [0, 0.212],
      [0.373, 0.284],
      [0.373, 0],
    ],
    12,
  )
  for (const y of [0.07, 0.301]) b.post('metal', iron, 0, y, 0, 0.043, 0.224 + y * 0.203, 12)
  b.post('fir', dark, 0, 0.361, 0, 1.747, 0.061, 7)
  b.turn(
    'matt',
    0x1c392b,
    0,
    0,
    0,
    [
      [0.508, 0],
      [0.762, 0.395],
      [1.583, 0.19],
      [2.205, 0],
    ],
    10,
  )
  // Irregular sprays with a central spine, drooping branch tips and small dustings of snow.
  for (let tier = 0; tier < 8; tier++) {
    const radius = 0.552 - tier * 0.059
    const count = 12 - tier
    const y = 0.834 + tier * 0.193
    for (let k = 0; k < count; k++) {
      const yaw = (k * 2 * Math.PI) / count + tier * 1.47
      b.at(0, y, 0, yaw, () => {
        const r = radius * (0.87 + 0.21 * b.random())
        const fall = r * (0.46 + 0.301 * b.random())
        const w = r * 0.46
        const heart: Point = [0, 0.121, 0]
        const spine: Point = [0, 0.066 - fall * 0.53, 0.72 * r]
        const tip: Point = [0, -fall, r]
        const col = b.pick([pine, 0x345348, 0x365b40, 0x1b4032, 0x274d37])
        for (const s of sides) {
          const side: Point = [s * w, -fall * 0.73, 0.714 * r]
          const spur: Point = [s * w * 0.51, -fall - 0.057, 0.913 * r]
          const p = s > 0 ? side : heart
          const q = s > 0 ? heart : side
          b.face('matt', col, p, q, spine)
          b.face('matt', tint(col, 1.18), s > 0 ? spur : spine, side, s > 0 ? spine : spur)
          b.face('matt', col, s > 0 ? tip : spur, s > 0 ? spur : tip, spine)
          b.face('matt', tint(col, 0.68), q, p, tip)
          // Smaller lateral sprays break up the silhouette of the tier.
          for (let j = 0; j < 3; j++) {
            const reach = 0.68 + 0.127 * j
            const tip: Point = [
              s * w * (1.39 - j * 0.345),
              -fall * (0.66 + 0.179 * j) - 0.061,
              reach * r,
            ]
            const foot: Point = [
              s * w * (0.56 - j * 0.18),
              -fall * (0.29 + j * 0.2),
              r * (reach - 0.16),
            ]
            const stem: Point = [
              s * w * (0.79 - j * 0.201),
              -fall * (0.52 + j * 0.19),
              r * (reach + 0.064),
            ]
            b.face('matt', tint(col, 1.1 - 0.11 * j), s > 0 ? stem : tip, s > 0 ? tip : stem, foot)
          }
        }
        if (tier > 0 && (k + tier) % 4 === 2) {
          b.face(
            'lime',
            snow,
            [-0.42 * w, spine[1] - 0.031, 0.67 * r],
            [0, spine[1] + 0.009, 0.827 * r],
            [0.49 * w, spine[1] - 0.026, 0.679 * r],
            [0, spine[1] + 0.079, 0.499 * r],
          )
        }
        if (k % 2 === tier % 2) bead(b, 0, -fall - 0.019, r, 0.039, k % 3 !== 1)
      })
    }
  }
  dust(b, 0, 0.363, 0, 0.551, 0.552, 0.04)
  bead(b, 0, 2.35, 0, 0.063, false)
}

export function skis(b: Workshop) {
  for (const s of sides) {
    b.at(
      s * 0.079,
      0,
      0,
      0,
      () => {
        b.box('fir', 0xb76e35, 0, 0.841, 0, 0.11, 1.679, 0.034)
        b.beam('fir', 0xa65a2a, [0, 1.674, 0], [0, 1.781, 0.044], 0.108, 0.032)
        b.beam('fir', 0x934023, [0, 1.775, 0.043], [0, 1.889, 0.143], 0.087, 0.031)
        for (const y of [0.135, 1.401]) {
          b.panel('matt', red, 0, y, 0.019, 0.109, 0.129)
          b.panel('matt', 0xfef1ca, 0, y + 0.024, 0.021, 0.108, 0.025)
        }
        for (const y of [0.69, 0.907]) {
          b.box('metal', iron, 0, y, 0.037, 0.114, 0.075, 0.039)
          b.box('metal', brass, 0, y + 0.046, 0.062, 0.072, 0.043, 0.072)
        }
        b.post('metal', brass, s * 0.109, 0, 0.019, 1.353, 0.012, 6)
        b.post('metal', iron, s * 0.109, 0.147, 0.019, 0.014, 0.053, 8)
        b.post('fir', dark, s * 0.109, 1.203, 0.019, 0.178, 0.026, 6)
      },
      -0.174,
      0.095 - s * 0.032,
    )
  }
}
