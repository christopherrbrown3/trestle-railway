import { festoon, firTree, skis, wreath } from './festive.ts'
import {
  boarding,
  chimney,
  cream,
  door,
  facades,
  forest,
  gable,
  pitchedRoof,
  plaster,
  windowFrame,
} from './joinery.ts'
import { clock, sign } from './prints.ts'
import { bench, cart, luggage, pendant, traveler } from './props.ts'
import { dust, snowSlope } from './snow.ts'
import {
  bone,
  brass,
  dark,
  halfTurn,
  iron,
  rightAngle,
  sides,
  tint,
  type Workshop,
} from './workshop.ts'

const spruce = 0x344f45
const wall = 3.9
const peak = 9.71
const eave = 7.43

export function platform(b: Workshop) {
  b.box('granite', 0xcabbab, 0, -0.18, 0, 12, 0.94, 5)
  b.box('flags', 0xd7ccba, 0, 0.339, -0.165, 12, 0.114, 4.67)
  for (let i = 0; i < 12; i++) {
    const x = i - 5.5
    b.box('flags', tint(0xf4ebda, 0.955 + b.random() * 0.045), x, 0.33, 2.333, 0.992, 0.132, 0.334)
    b.box('matt', tint(0xeaddbc, 0.923 + b.random() * 0.071), x, 0.397, 1.908, 0.998, 0.006, 0.104)
    b.box('matt', 0x9d9687, x, 0.397, 2.372, 0.989, 0.006, 0.019)
  }
}

function counter(b: Workshop) {
  for (const s of sides) {
    windowFrame(b, s * 6.69, 1.676, 1.241, 1.487, undefined, false, forest, true)
    windowFrame(b, s * 2.59, 1.728, 1.553, 1.471, undefined, false, forest, true)
    door(b, s * 4.652, 1.267, 2.442)
  }
  door(b, 0, 1.896, 2.59, spruce, 2)
  sign(b, 'tickets', 0, 3.043, 0.048, 1.04)
  sign(b, 'bags', -4.652, 2.904, 0.045, 0.946)
  sign(b, 'waiting', 4.652, 2.904, 0.045, 0.949)
  sign(b, 'poster', -1.451, 1.802, 0.043, 0.663, brass)
  sign(b, 'timetable', 1.449, 1.802, 0.043, 0.686, brass)
  b.box('fir', dark, 2.583, 0.889, 0.197, 1.934, 0.103, 0.432)
  for (const x of [1.913, 3.261]) b.beam('metal', iron, [x, 0.559, 0.053], [x, 0.85, 0.315], 0.047)
  for (const s of sides) {
    b.box('metal', spruce, s * 6.69, 2.784, 0.178, 1.825, 0.099, 0.395)
    b.box('fir', bone, s * 6.69, 2.693, 0.342, 1.78, 0.112, 0.067)
  }
}

// Riveted canopy columns taper below a cast collar. The two clocks face trains on approach.
function canopy(b: Workshop) {
  for (const x of [-6.84, -2.28, 2.28, 6.84]) {
    const z = 6.329
    b.spot(x, z, 0.91, 0.75)
    b.turn(
      'metal',
      spruce,
      x,
      0,
      z,
      [
        [0, 0.172],
        [0.174, 0.172],
        [0.233, 0.141],
        [0.66, 0.105],
        [0.74, 0.136],
        [0.795, 0.096],
        [2.746, 0.079],
        [2.891, 0.137],
        [3.086, 0.156],
      ],
      12,
    )
    for (const y of [0.678, 2.869]) b.post('metal', brass, x, y, z, 0.047, 0.145)
    b.box('metal', spruce, x, 3.079, z, 0.43, 0.183, 0.38)
    b.beam('fir', dark, [x, 3.644, wall], [x, 3.193, 6.679], 0.184)
    b.beam('metal', spruce, [x, 2.544, z], [x, 3.314, 5.464], 0.116)
    for (const s of sides) {
      b.beam('metal', spruce, [x, 2.494, z], [x + s * 0.779, 3.156, z], 0.094)
      b.post('metal', brass, x + s * 0.311, 2.767, z, 0.433, 0.022, 7)
    }
  }
  b.box('fir', dark, 0, 3.187, 6.331, 15.731, 0.154, 0.214)
  b.at(
    0,
    3.511,
    5.325,
    0,
    () => {
      if (b.winter) b.at(0, 0, -1.477, 0, () => snowSlope(b, 15.994, 2.955, 0.124, 0))
      b.box('fir', 0x9a684a, 0, 0, 0, 15.882, 0.103, 2.924)
      b.box('metal', 0x647673, 0, 0.085, 0, 15.954, 0.081, 2.955)
      for (let i = 0; i <= 25; i++)
        b.box('metal', 0x475a59, (i - 12.5) * 0.631, 0.136, 0, 0.031, 0.046, 2.945)
      for (const s of sides) b.box('fir', spruce, s * 7.963, -0.021, 0, 0.086, 0.249, 2.989)
    },
    0.164,
  )
  b.box('fir', spruce, 0, 3.221, 6.755, 16.045, 0.237, 0.108)
  b.box('fir', bone, 0, 3.165, 6.819, 16.094, 0.046, 0.043)
  b.box('metal', 0x485952, 0, 3.344, 6.792, 16.155, 0.071, 0.108)
  for (const x of [-5.8, -3.69, 0, 3.69, 5.8]) {
    b.post('metal', iron, x, 3.115, 5.29, 0.389, 0.024)
    pendant(b, x, 3.041, 5.29)
    b.spot(x, 5.56, 4.35, 4.03, true)
    b.spot(x, 3.943, 7.89, 1.49)
  }
  for (const s of sides) {
    b.post('metal', iron, s * 1.467, 2.848, 6.602, 0.38, 0.031)
    b.post('metal', iron, s * 5.047, 2.896, 6.23, 0.345, 0.043)
    for (const dir of sides)
      b.at(s * 5.047, 2.612, 6.23, dir * rightAngle, () => clock(b, 0, 0, 0, 0.405))
  }
  sign(b, 'station', 0, 2.683, 6.576, 3.744)
  sign(b, 'one', -7.395, 2.741, 6.338, 0.592)
  b.post('metal', iron, -7.395, 3.006, 6.374, 0.205, 0.034)
}

function dormer(b: Workshop) {
  const span = 3.1,
    start = 7.013,
    low = 8.158,
    top = 9.303
  const face = 4.302
  b.at(0, 0, face, 0, () => {
    b.panel('lime', cream, 0, (start + low) / 2, 0, span, low - start)
    gable(b, span, low, top, cream, false)
    for (const s of sides) {
      b.box('fir', dark, s * (span / 2 - 0.036), (start + low) / 2, 0.064, 0.117, low - start, 0.131)
      b.beam('fir', dark, [(s * span) / 2, low, 0.068], [0, top, 0.068], 0.115)
      b.box('fir', dark, s * (span / 2 - 0.04), (start + low) / 2, -0.996, 0.137, low - start, 2.029)
    }
    clock(b, 0, 8.032, 0.065, 0.706)
    b.at(0, 0, -1.48, rightAngle, () =>
      pitchedRoof(b, 2.99, span, low, top, 0x88604a, 0.226, dark, false),
    )
  })
}

function steps(b: Workshop, w: number) {
  b.box('granite', 0xbbae99, 0, -0.555, 0.157, w, 1.036, 0.317)
  for (let j = 0; j < 6; j++) {
    const depth = 0.62 + j * 0.299
    b.box('granite', 0xc3b9aa, 0, -0.554 - j * 0.078, depth - 0.155, w, 1.07 - j * 0.156, 0.31)
    b.box('flags', 0xe6dbca, 0, -0.036 - j * 0.156, depth - 0.166, w + 0.065, 0.073, 0.392)
  }
  for (const s of sides) {
    const x = s * (w / 2 - 0.064)
    for (const j of [0, 5]) b.post('metal', spruce, x, -j * 0.156, 0.53 + j * 0.299, 0.895, 0.036, 8)
    b.beam('metal', spruce, [x, 0.947, 0.394], [x, 0.051, 2.116], 0.075)
    b.beam('metal', spruce, [x, 0.436, 0.542], [x, -0.334, 2.021], 0.034)
  }
}

export function station(b: Workshop) {
  const timber = b.winter ? 0x794637 : 0x9f6847
  const shutters = b.winter ? 0x883736 : 0x47765d
  facades(b, 16, wall * 2, (w, i) => {
    plaster(b, w, 3.865, cream, 0.654, 1.1)
    boarding(b, w, 3.865, eave, timber)
    if (i % 2) {
      gable(b, w, eave, peak, timber)
      for (const s of sides) {
        windowFrame(b, s * 2.326, 1.78, 1.127, 1.555, forest, false, forest)
        windowFrame(b, s * 1.785, 5.659, 1.118, 1.385, b.winter ? shutters : 0x48785e, true)
      }
      door(b, 0, 1.566, 2.464, forest, 2)
      steps(b, 2.28)
      sign(b, 'station', 0, 7.561, 0.259, 4.267)
      if (b.winter) {
        dust(b, 0, 2.954, 0.453, 2.413, 0.933, 0.127)
        wreath(b, 0, 5.397, 0.224)
        festoon(b, 0, 2.837, 0.918, 2.227, 1, 0.124)
      }
      b.box('metal', spruce, 0, 2.887, 0.437, 2.351, 0.136, 0.941)
      for (const s of sides)
        b.beam('metal', spruce, [s * 0.959, 2.333, 0.065], [s * 0.959, 2.886, 0.738], 0.066)
    } else {
      for (const x of [-6.28, -3.129, 0, 3.129, 6.28]) {
        windowFrame(b, x, 5.719, 1.204, 1.486, shutters, true)
      }
      if (i === 0) counter(b)
      else {
        for (const x of [-6.28, -3.129, 3.129, 6.28]) windowFrame(b, x, 1.736, 1.241, 1.581, spruce)
        door(b, 0, 1.845, 2.592, spruce, 2)
        steps(b, 2.56)
        sign(b, 'station', 0, 3.414, 0.026, 3.479)
      }
    }
    for (const s of sides) {
      for (let j = 0; j < 9; j++)
        b.box(
          'granite',
          j % 2 ? 0xbfb5a4 : 0xd6c8b4,
          s * (w / 2 - 0.127),
          0.874 + j * 0.344,
          0.033,
          j % 2 ? 0.457 : 0.334,
          0.332,
          0.137,
        )
    }
  })
  pitchedRoof(b, 16, wall * 2, eave, peak, 0xb77351, 0.93)
  dormer(b)
  for (const s of sides) chimney(b, s * 5.019, -0.901, peak)
  canopy(b)
  b.at(-6.538, 0, 4.628, 0, () => bench(b))
  b.at(-5.047, 0, 4.748, 0.371, () => luggage(b))
  b.at(-3.519, 0, 5.278, 0.63, () => traveler(b))
  b.at(-2.773, 0, 5.411, -0.95, () => traveler(b), 0, 0, 0.936)
  b.at(2.708, 0, 4.737, halfTurn - 0.43, () => traveler(b), 0, 0, 0.95)
  b.at(3.043, 0, 6.147, 0.28, () => traveler(b, true))
  b.at(6.209, 0, 4.983, -0.18, () => cart(b))
  if (b.winter) {
    // High points over the clock brackets keep both faces clear.
    for (const s of sides) {
      festoon(b, s * 3.547, 3.19, 6.837, 3, 1, 0.236)
      const span = s === 1 ? 2.874 : 1.801
      festoon(b, s * (5.047 + span / 2), 3.19, 6.837, span, 1, span * 0.08)
      festoon(b, s * 5.037, 6.773, 4.509, 5.696, 2, 0.183, 0.033)
    }
    b.at(-7.615, 0, 5.539, 0, () => firTree(b))
    b.at(7.471, 0, 4.384, -0.171, () => skis(b))
  }
}
