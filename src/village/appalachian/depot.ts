import { rightAngle, sides, type Workshop } from '../workshop.ts'

const brick = 0x8a4a38
const slate = 0x596067
const green = 0x4a6350
const stone = 0xc9bda6

/** A hipped roof over a w by d eave. */
function hip(b: Workshop, w: number, d: number, base: number, rise: number) {
  const run = d / 2
  const ridge = (w - d) / 2
  for (const s of sides)
    b.at(0, base, 0, s > 0 ? 0 : 2 * rightAngle, () => {
      b.face('matt', slate, [-w / 2, 0, run], [w / 2, 0, run], [ridge, rise, 0], [-ridge, rise, 0])
      b.face('matt', slate, [w / 2, 0, run], [w / 2, 0, -run], [ridge, rise, 0])
    })
}

/**
 * The depot in outline: platform, brick hall, office, roofs and canopy. It stands in where the
 * Blender model (tools/scenery/town/depot.py) has not loaded, and in tests that load no files.
 */
export function depot(b: Workshop) {
  b.box('granite', 0xa99580, 0, -0.645, 5.8, 35.9, 1.05, 6)
  b.box('flags', 0x9b7a68, 0, -0.06, 5.7, 35.98, 0.12, 5.6)
  b.box('lime', stone, 0, -0.08, 8.67, 36, 0.16, 0.46)
  b.box('granite', 0xa99580, 0, -0.6, 0, 25.4, 1.2, 7.4)
  b.box('lime', brick, 0, 2.2, 0, 25.2, 4.4, 7.2)
  b.box('lime', brick, 0, 6.09, 0, 10.8, 3.4, 7.24)
  b.box('matt', green, 0, 5.95, 4.1, 3.25, 2.6, 1.1)
  hip(b, 26.44, 8.36, 4.57, 1.62)
  hip(b, 12, 8.44, 7.98, 2.03)
  // Dark openings in the hall, and the nine lamps under the canopy.
  for (const s of sides)
    for (let j = -3; j <= 3; j++) b.box('metal', 0x2a2723, j * 3.6, 1.7, s * 3.61, 1.5, 1.8, 0.04)
  for (const s of sides) b.box('lime', brick, s * 8.64, 6.2, -0.4, 0.9, 2.4, 0.9)
  b.beam('matt', slate, [0, 4.42, 3.5], [0, 3.76, 7.9], 0.06, 35.98)
  b.box('matt', green, 0, 3.6, 7.78, 36, 0.3, 0.12)
  b.box('matt', green, 0, 3.65, 6.96, 35.9, 0.25, 0.2)
  for (const s of sides) {
    for (let j = 0; j < 5; j++) {
      const x = s * (1.8 + j * 3.6)
      b.beam('matt', green, [x, 2.4, 3.8], [x, 3.6, 6.6], 0.16)
      if (j === 4) b.box('matt', green, x, 1.9, 3.8, 0.27, 3.8, 0.27)
    }
  }
  for (let j = -4; j <= 4; j++) b.box('bulb', 0xffda9e, j * 3.6 + 1.06, 2.9, 5.7, 0.07, 0.1, 0.07)
}
