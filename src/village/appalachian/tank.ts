import { sides, type Workshop } from '../workshop.ts'

/**
 * The water tank in outline: frame, tub, roof and raised spout. It stands in where the Blender
 * model (tools/scenery/trackside/tank.py) has not loaded, and in tests that load no files.
 */
export function tank(b: Workshop) {
  const oak = 0x4b3f33
  const iron = 0x2f2c29
  const axis = -0.6
  for (const s of sides) {
    for (const [x, z] of [
      [0.95, 2.35],
      [2.6, 0.85],
      [0.9, 0.85],
    ]) {
      for (const t of sides) {
        b.box('timber', oak, s * x, 2.5, axis + t * z, 0.3, 4.24, 0.3)
        b.box('lime', 0x978f81, s * x, 0.05, axis + t * z, 0.56, 0.7, 0.56)
      }
    }
    b.box('timber', oak, 0, 4.79, axis + s * 2.35, 3.48, 0.34, 0.3)
    b.box('timber', oak, 0, 4.79, axis + s * 0.85, 5.72, 0.34, 0.3)
    b.beam('timber', oak, [-2.6, 0.9, axis + s * 1.03], [2.6, 4.2, axis + s * 1.03], 0.2, 0.07)
    // The gallows that carries the spout.
    b.box('timber', oak, s * 0.62, 8.2, 2.45, 0.16, 3.1, 0.16)
    b.beam('timber', oak, [s * 0.62, 9.6, 2.4], [s * 0.62, 9.6, 4.1], 0.16)
  }
  b.turn(
    'timber',
    0x6a3b2e,
    0,
    5.18,
    axis,
    [
      [0, 0],
      [0, 3.03],
      [4.4, 2.94],
    ],
    20,
  )
  for (const y of [5.34, 5.84, 6.42, 7.11, 7.96, 9.3]) {
    b.turn(
      'metal',
      iron,
      0,
      y,
      axis,
      [
        [-0.05, 3.05],
        [0.05, 3.05],
      ],
      20,
    )
  }
  b.turn(
    'tin',
    0x6d6458,
    0,
    9.46,
    axis,
    [
      [0, 2.9],
      [0, 3.36],
      [1.76, 0],
    ],
    20,
  )
  b.beam('metal', iron, [0, 5.62, 2.72], [0, 8.6, 4.6], 0.3)
}
