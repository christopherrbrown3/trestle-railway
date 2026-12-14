import {
  balcony,
  boarding,
  chimney,
  cream,
  door,
  facades,
  forest,
  gable,
  pitchedRoof,
  planter,
  plaster,
  windowFrame,
} from './joinery.ts'
import { market } from './market.ts'
import { sign } from './prints.ts'
import { dust } from './snow.ts'
import { bone, dark, iron, oak, rightAngle, sides, tint, type Workshop } from './workshop.ts'

const palettes = [
  [0x87604b, 0xe8ddc3, 0x476963, 0x706b63],
  [0x6e4b37, 0xe8cfad, 0xa44436, 0x9c6450],
  [0x9e6544, 0xdacaab, 0x486071, 0x5f6970],
  [0x715445, 0xf0dfc9, 0x7b4936, 0x97705a],
] as const

export function chalet(b: Workshop) {
  const [timber, lime, shutters, tiles] = b.pick(palettes)
  const rustic = b.random() > 0.45
  const w = 8.03,
    d = 5.21,
    sill = 2.884,
    eave = 5.566,
    peak = rustic ? 7.451 : 8.015
  facades(b, w, d, (width, i) => {
    if (rustic) {
      b.panel('granite', 0xcfc4b0, 0, (sill - 0.56) / 2, 0, width, sill + 0.56, undefined, 0.67, 0.84)
    } else plaster(b, width, sill, lime)
    boarding(b, width, sill, eave, timber)
    // Alternating projected log ends at each corner, with individually stained end grain.
    for (const s of sides)
      for (let j = 0; j < 6; j++) {
        b.box(
          'fir',
          tint(timber, 0.81 + b.random() * 0.24),
          s * (width / 2 - 0.045),
          sill + 0.127 + 0.21 * (i % 2) + 0.425 * j,
          0.145,
          0.174,
          0.188,
          0.291,
        )
      }
    if (i % 2 === 0) {
      gable(b, width, eave, peak, timber)
      for (const s of sides) {
        windowFrame(b, s * 2.48, 1.487, 0.952, 1.187, shutters, i === 0, cream)
        windowFrame(b, s * 2.48, 4.136, 0.95, 1.063, shutters)
      }
      if (i === 0) {
        door(b, 0, 1.15, 2.115, tint(timber, 0.83))
        b.at(0, sill, 0, 0, () => door(b, 0, 1.053, 1.957, tint(timber, 0.78)))
        balcony(b, rustic ? 7.63 : 6.993, sill, 0.953, timber)
        b.at(0, 0, 0.175, 0, () =>
          windowFrame(b, 0, eave + 0.592, 0.625, 0.666, undefined, false, cream),
        )
        for (const s of sides) {
          b.box('fir', tint(timber, 1.22), s * 2.067, eave + 0.283, 0.131, 0.169, 0.195, 0.827)
          b.beam(
            'fir',
            dark,
            [s * 2.067, eave - 0.26, 0.062],
            [s * 2.067, eave + 0.257, 0.503],
            0.114,
          )
        }
      } else windowFrame(b, 0, 4.042, 0.722, 0.991)
    } else {
      for (const s of sides) {
        windowFrame(b, s * 1.146, 1.456, 0.835, 1.032, shutters)
        windowFrame(b, s * 1.146, 4.092, 0.839, 1.06, shutters)
      }
    }
  })
  b.at(0, 0, 0, rightAngle, () => pitchedRoof(b, d, w, eave, peak, tiles, 0.761, dark))
  chimney(b, b.pick(sides) * 1.158, b.pick(sides) * 1.273, peak, lime)
}

function awning(b: Workshop, x: number) {
  for (let j = 0; j < 11; j++) {
    const color = j % 2 === 0 ? 0x8e392e : 0xffebc9,
      u = x + (j - 5) * 0.326
    b.at(u, 2.713, 0.65, 0, () => b.box('matt', color, 0, 0, 0, 0.328, 0.052, 1.395), 0.317)
    b.box('matt', color, u, 2.414, 1.301, 0.327, 0.19, 0.064)
  }
  for (const s of sides)
    b.beam('metal', iron, [x + s * 1.621, 2.049, 0.055], [x + s * 1.621, 2.49, 1.27], 0.04)
}

function seats(b: Workshop) {
  b.spot(0, 0, 2.785, 1.286)
  b.turn(
    'metal',
    iron,
    0,
    0,
    0,
    [
      [0, 0.272],
      [0.064, 0.272],
      [0.117, 0.06],
      [0.71, 0.04],
      [0.725, 0.196],
    ],
    9,
  )
  b.post('fir', oak, 0, 0.712, 0, 0.053, 0.397, 16)
  for (const s of sides)
    b.at(s * 0.662, 0, 0, -s * rightAngle, () => {
      b.box('fir', oak, 0, 0.448, 0, 0.428, 0.058, 0.424)
      for (const i of sides) {
        b.beam('metal', iron, [i * 0.181, 0, 0.213], [i * 0.18, 0.433, 0.12], 0.038)
        b.beam('metal', iron, [i * 0.181, 0, -0.216], [i * 0.18, 0.858, -0.24], 0.038)
      }
      for (const y of [0.697, 0.806]) b.box('fir', oak, 0, y, -0.229, 0.428, 0.082, 0.036)
    })
  b.post('matt', bone, -0.102, 0.766, 0.05, 0.117, 0.059, 7)
  b.post('matt', 0xb19077, 0.131, 0.766, -0.053, 0.148, 0.047, 7)
}

export function inn(b: Workshop) {
  const w = 11.787,
    d = 6.539,
    eave = 8.889,
    peak = 11.286
  const paint = 0xf0cf99,
    shutters = 0x8a4637
  facades(b, w, d, (width, i) => {
    plaster(b, width, eave, paint)
    for (const y of [3.486, 6.076, eave - 0.121]) {
      b.box('lime', cream, 0, y, 0.064, width + 0.186, 0.154, 0.162)
      b.box('lime', 0xc69160, 0, y - 0.128, 0.047, width + 0.114, 0.094, 0.084)
    }
    for (const s of sides) {
      b.panel('lime', cream, s * (width / 2 - 0.211), 4.511, 0.024, 0.422, 8.689)
      for (const y of [1.01, 3.044, 5.686, 8.41])
        b.box('lime', 0xe2bd8c, s * (width / 2 - 0.178), y, 0.051, 0.499, 0.141, 0.192)
    }
    const positions = i % 2 === 0 ? [-4.085, -1.375, 1.375, 4.085] : [-1.403, 1.403]
    for (const x of positions) {
      windowFrame(b, x, 7.418, 1.025, 1.329, shutters, i === 0, bone)
      if (i === 0 && x === 1.375) b.at(x, 3.536, 0, 0, () => door(b, 0, 0.963, 1.937, shutters))
      else windowFrame(b, x, 4.796, 1.025, 1.333, shutters, false, bone)
      if (i !== 0) windowFrame(b, x, 1.728, 1.274, 1.687, undefined, false, forest)
    }
    if (i % 2) {
      gable(b, width, eave, peak, paint, false)
      windowFrame(b, 0, 9.597, 0.746, 0.839, shutters)
    }
    if (i === 0) {
      balcony(b, 10.461, 3.519, 0.927, 0x79503b)
      sign(b, 'inn', 0, 3.174, 1.041, 4.685, 0xaf9061)
      door(b, 0, 1.429, 2.477, forest, 2)
      for (const s of sides) {
        windowFrame(b, s * 3.696, 1.607, 2.608, 1.732, undefined, false, forest, true)
        if (!b.winter) {
          awning(b, s * 3.696)
          b.at(s * 3.711, 0.071, 1.234, 0.149 * s, () => seats(b))
        }
      }
      b.box('flags', 0xe1d6c2, 0, -0.041, 0.85, 11.786, 0.22, 1.75)
      if (b.winter) market(b)
      sign(b, 'cafe', 1.461, 1.856, 0.087, 0.771)
      planter(b, -1.541, 0.267, 0.462, 1.034)
      b.box('granite', bone, -1.541, 0.121, 0.462, 1, 0.242, 0.256)
    }
  })
  pitchedRoof(b, w, d, eave, peak, 0x645e61, 0.831)
  chimney(b, -4.382, 0.404, peak)
  chimney(b, 3.465, -0.925, peak)
}

export function shed(b: Workshop) {
  const w = 5.817,
    d = 3.466,
    eave = 3.118,
    peak = 4.332
  const board = 0x90735c
  facades(b, w, d, (width, i) => {
    b.panel('granite', 0xc2b6a0, 0, -0.069, 0, width, 0.979)
    b.panel('fir', dark, 0, 1.759, 0, width, 2.677)
    const count = Math.ceil(width / 0.286),
      step = width / count
    for (let j = 0; j < count; j++) {
      const x = step * (j - (count - 1) / 2)
      b.beam(
        'fir',
        tint(board, 0.793 + 0.264 * b.random()),
        [x, 0.359, 0.038],
        [x, eave - 0.113, 0.038],
        step - 0.009,
        0.075,
      )
    }
    if (i % 2) {
      gable(b, width, eave, peak, board)
      b.at(0, 0, 0.081, 0, () => windowFrame(b, 0, 1.92, 0.856, 0.793, undefined, false, dark))
    } else if (i === 0) {
      b.box('metal', iron, 0, 2.887, 0.121, 5.289, 0.109, 0.127)
      for (const s of sides) {
        const x = s * 0.856
        b.box('fir', dark, x, 1.393, 0.116, 1.676, 2.738, 0.129)
        for (let j = 0; j < 7; j++)
          b.box(
            'fir',
            tint(0x795943, 0.896 + 0.211 * b.random()),
            x + (j - 3) * 0.232,
            1.399,
            0.19,
            0.219,
            2.703,
            0.056,
          )
        for (const y of [0.306, 2.486]) b.box('fir', dark, x, y, 0.226, 1.675, 0.136, 0.084)
        b.beam(
          'fir',
          tint(board, 0.838),
          [x - s * 0.73, 0.335, 0.229],
          [x + s * 0.73, 2.477, 0.229],
          0.137,
          0.089,
        )
        b.box('metal', iron, s * 0.147, 1.262, 0.28, 0.075, 0.211, 0.077)
        for (const off of sides)
          b.box('metal', iron, x + off * 0.639, 2.752, 0.195, 0.052, 0.326, 0.093)
      }
    }
    for (const s of sides)
      b.box('fir', dark, s * (width / 2 - 0.043), 1.645, 0.068, 0.179, 2.673, 0.16)
  })
  pitchedRoof(b, w, d, eave, peak, 0x766c60, 0.439, dark, false)
  // Cut logs stacked below the side eaves.
  b.at(-w / 2 - 0.311, 0, 0, -rightAngle, () => {
    if (b.winter) dust(b, 0, 1.032, 0.018, 1.386, 0.418, 0.133)
    b.box('fir', dark, 0, 0.088, 0, 2.308, 0.169, 0.446)
    for (let j = 0; j < 5; j++)
      for (let k = 0; k < 11 - j; k++) {
        const x = (k - (10 - j) / 2) * 0.193
        b.at(
          x,
          0.259 + j * 0.176,
          -0.201 + b.random() * 0.026,
          0,
          () => {
            b.turn(
              'fir',
              dark,
              0,
              0,
              0,
              [
                [0, 0.096],
                [0.432, 0.096],
                [0.432, 0.079],
              ],
              7,
            )
            b.turn(
              'matt',
              tint(0xc79661, 0.84 + b.random() * 0.224),
              0,
              0,
              0,
              [
                [0.432, 0.079],
                [0.432, 0],
              ],
              7,
            )
          },
          rightAngle,
        )
      }
  })
}
