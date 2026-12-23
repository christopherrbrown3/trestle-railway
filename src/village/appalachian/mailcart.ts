import { rightAngle, sides, type Workshop } from '../workshop.ts'

/**
 * The mail cart in outline: bed, racks, wheels, crate and sacks. It stands in where the Blender
 * model (tools/scenery/trackside/mailcart.py) has not loaded.
 */
export function mailcart(b: Workshop) {
  const green = 0x38432f
  const red = 0x7a3527
  const canvas = 0xb5a686
  b.box('timber', green, 0, 0.71, 0, 2.12, 0.17, 0.96)
  for (const s of sides) {
    b.box('timber', green, s * 1.02, 1.02, 0, 0.06, 0.45, 0.94)
    b.box('timber', green, 0, 0.99, s * 0.47, 2.04, 0.055, 0.022)
    for (const [x, r] of [
      [-0.67, 0.31],
      [0.66, 0.25],
    ]) {
      b.at(x, r, s * 0.385, 0, () => b.post('metal', red, 0, -0.023, 0, 0.046, r, 14), rightAngle)
    }
  }
  b.box('timber', 0x8a7353, -0.62, 1.03, -0.03, 0.68, 0.46, 0.52)
  b.turn(
    'matt',
    canvas,
    -0.02,
    0.8,
    0.02,
    [
      [0, 0.2],
      [0.35, 0.24],
      [0.76, 0.06],
      [0.86, 0.09],
    ],
    10,
    0.8,
  )
  for (const s of sides) b.box('matt', canvas, 0.6, 0.96, s * 0.23, 0.72, 0.32, 0.4)
}
