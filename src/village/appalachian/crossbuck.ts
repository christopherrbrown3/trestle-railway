import { halfTurn, rightAngle, sides, type Workshop } from '../workshop.ts'

/**
 * The crossing sign in outline: a post and two boards on each face. It stands in where
 * the Blender model (tools/scenery/trackside/crossbuck.py) has not loaded.
 */
export function crossbuck(b: Workshop) {
  const white = 0xe2ddd0
  b.box('matt', white, 0, 1.73, 0, 0.15, 3.78, 0.15)
  b.box('lime', 0x978f81, 0, -0.1, 0, 0.42, 0.36, 0.42)
  for (const s of sides) {
    b.at(0, 3.03, 0, s < 0 ? halfTurn : 0, () => {
      for (const [tilt, z] of [
        [-rightAngle / 2, 0.092],
        [rightAngle / 2, 0.106],
      ] as const) {
        b.at(
          0,
          0,
          z,
          0,
          () => {
            b.box('matt', white, 0, 0, -0.008, 1.86, 0.234, 0.014)
          },
          0,
          tilt,
        )
      }
    })
  }
}
