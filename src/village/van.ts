import { sign } from './prints.ts'
import { bone, halfTurn, iron, type Point, rightAngle, sides, type Workshop } from './workshop.ts'

const tyre = 0x242521
const chrome = 0xc3c3b6
const yellow = 0xe0a63d
const ink = 0x2e3f40

type Section = [height: number, aft: number, nose: number, halfWidth: number, radius: number]

// Loft sheet metal between softly rounded sections. Each section can change
// the front rake, rear rake, height, width and corner radius independently.
function body(b: Workshop, color: number, sections: Section[]) {
  let last: Point[] = []
  for (const [y, l, r, w, radius] of sections) {
    const points: Point[] = []
    for (let corner = 0; corner < 4; corner++) {
      const x = corner < 2 ? r - radius : l + radius
      const z = corner === 0 || corner === 3 ? w - radius : radius - w
      for (let i = 0; i <= 3; i++) {
        const a = (corner + i / 3) * rightAngle
        points.push([x + Math.sin(a) * radius, y, z + Math.cos(a) * radius])
      }
    }
    if (last.length) {
      for (let j = 0; j < points.length; j++) {
        const k = (j + 1) % points.length
        b.face('metal', color, last[j], last[k], points[k], points[j])
      }
    }
    last = points
  }
  const [y, l, r] = sections[sections.length - 1]
  for (let j = 0; j < last.length; j++)
    b.face('metal', color, last[j], last[(j + 1) % last.length], [(l + r) / 2, y, 0])
}

function wheel(b: Workshop, x: number) {
  b.at(
    x,
    0.321,
    0.703,
    0,
    () => {
      b.turn(
        'matt',
        tyre,
        0,
        0,
        0,
        [
          [-0.112, 0],
          [-0.117, 0.281],
          [-0.074, 0.321],
          [0.072, 0.321],
          [0.113, 0.296],
          [0.122, 0.152],
          [0.116, 0],
        ],
        20,
      )
      b.turn(
        'metal',
        bone,
        0,
        0,
        0,
        [
          [0.12, 0.192],
          [0.134, 0.186],
          [0.145, 0.166],
          [0.137, 0.146],
          [0.138, 0],
        ],
        16,
      )
      b.turn(
        'metal',
        chrome,
        0,
        0,
        0,
        [
          [0.136, 0.119],
          [0.172, 0.103],
          [0.184, 0.041],
          [0.184, 0],
        ],
        16,
      )
    },
    rightAngle,
  )
  // Rolled wheel arch and reveal.
  const p = (a: number, r: number, z: number): Point => [
    x + Math.cos(a) * r,
    0.321 + Math.sin(a) * r,
    z,
  ]
  for (let j = 0; j < 14; j++) {
    const u = (j * Math.PI) / 14,
      v = ((j + 1) * Math.PI) / 14
    b.face(
      'matt',
      tyre,
      p(u, 0.018, 0.794),
      p(u, 0.355, 0.794),
      p(v, 0.355, 0.794),
      p(v, 0.018, 0.794),
    )
    b.face(
      'metal',
      yellow,
      p(u, 0.351, 0.845),
      p(u, 0.402, 0.845),
      p(v, 0.402, 0.845),
      p(v, 0.351, 0.845),
    )
    b.face(
      'metal',
      yellow,
      p(v, 0.402, 0.845),
      p(u, 0.402, 0.845),
      p(u, 0.402, 0.764),
      p(v, 0.402, 0.764),
    )
  }
}

export function van(b: Workshop) {
  b.spot(0, 0, 5.84, 2.94)
  b.box('matt', tyre, 0, 0.35, 0, 4, 0.191, 1.35)
  body(b, yellow, [
    [0.279, -2.018, 2.035, 0.738, 0.223],
    [0.393, -2.076, 2.074, 0.794, 0.209],
    [1.054, -2.077, 2.075, 0.784, 0.231],
    [1.091, -2.073, 2.062, 0.781, 0.231],
  ])
  body(b, bone, [
    [1.092, -2.076, 2.062, 0.79, 0.238],
    [1.144, -2.074, 2.051, 0.791, 0.241],
  ])
  body(b, yellow, [
    [1.144, -2.061, 2.039, 0.769, 0.199],
    [1.903, -2.01, 1.819, 0.681, 0.226],
  ])
  body(b, bone, [
    [1.902, -2.061, 1.88, 0.726, 0.241],
    [1.96, -2.042, 1.858, 0.714, 0.237],
    [2.021, -1.996, 1.82, 0.67, 0.209],
    [2.064, -1.824, 1.611, 0.57, 0.189],
  ])
  for (const side of sides) {
    b.at(0, 0, 0, side === 1 ? 0 : halfTurn, () => {
      wheel(b, -1.327 * side)
      wheel(b, 1.329 * side)
      b.at(
        0,
        1.507,
        0.736,
        0,
        () => {
          b.box('matt', ink, side * 1.074, 0, 0, 0.987, 0.629, 0.027)
          b.glass(side * 1.074, 0, 0.018, 0.924, 0.56, 0)
          b.box('metal', chrome, side * 1.338, 0, 0.022, 0.033, 0.601, 0.017)
          sign(b, 'post', side * -0.708, 0, -0.015, 0.887, chrome)
          for (let j = 0; j < 7; j++)
            b.panel('matt', ink, -1.578 * side, 0.033 * j - 0.16, 0.014, 0.182, 0.014)
        },
        -0.113,
      )
      for (const x of [0.472, 1.661]) b.box('matt', iron, x * side, 0.889, 0.791, 0.012, 0.421, 0.012)
      b.box('metal', chrome, 0.651 * side, 0.963, 0.806, 0.205, 0.042, 0.05)
      b.box('metal', ink, -0.118 * side, 0.645, 0.798, 1.584, 0.021, 0.019)
      b.beam('metal', chrome, [1.506 * side, 1.174, 0.76], [1.537 * side, 1.379, 0.918], 0.024)
      b.box('metal', chrome, 1.537 * side, 1.405, 0.918, 0.09, 0.139, 0.045)
      b.box('metal', chrome, 1.537 * side, 1.405, 0.946, 0.069, 0.116, 0.008)
    })
  }
  for (const signX of sides)
    b.at(signX * 2.096, 0, 0, signX * rightAngle, () => {
      b.box('metal', chrome, 0, 0.361, 0, 1.516, 0.111, 0.126)
      b.box('matt', bone, 0, 0.498, 0.038, 0.36, 0.113, 0.023)
      for (const s of sides) b.box('matt', iron, s * 0.121, 0.366, 0.068, 0.037, 0.182, 0.061)
      if (signX > 0) {
        b.at(
          0,
          1.507,
          -0.167,
          0,
          () => {
            b.box('matt', ink, 0, 0, 0, 1.191, 0.674, 0.048)
            b.glass(0, 0, 0.029, 1.116, 0.617, 0)
            b.box('metal', bone, 0, 0, 0.037, 0.032, 0.655, 0.036)
            for (const s of sides)
              b.beam('metal', iron, [s * 0.455, -0.305, 0.065], [s * 0.136, -0.216, 0.065], 0.019)
          },
          -0.282,
        )
        b.box('matt', ink, 0, 0.79, -0.037, 0.705, 0.267, 0.044)
        for (let j = 0; j < 5; j++)
          b.box('metal', chrome, 0, 0.69 + 0.05 * j, -0.009, 0.728, 0.014, 0.027)
        for (const s of sides)
          b.at(
            s * 0.487,
            0.886,
            -0.05,
            0,
            () => {
              b.post('metal', chrome, 0, 0, 0, 0.067, 0.137, 12)
              b.post('matt', 0xffe7bc, 0, 0.053, 0, 0.046, 0.109, 12)
            },
            rightAngle,
          )
      } else {
        for (const s of sides) {
          b.box('matt', ink, s * 0.337, 1.515, -0.079, 0.581, 0.419, 0.066)
          b.glass(s * 0.337, 1.515, -0.041, 0.523, 0.368, 0)
          b.box('matt', 0x962827, s * 0.556, 0.676, -0.014, 0.095, 0.201, 0.059)
        }
        b.box('metal', chrome, 0, 0.824, -0.006, 0.139, 0.048, 0.066)
      }
    })
}
