import { rightAngle, sides, type Workshop } from '../workshop.ts'

const siding = [0xb9a98f, 0x99a58f, 0xc9c0ab]
const roof = 0x6c5a52

/** Two roof planes on a ridge along Z. */
export function gabled(b: Workshop, w: number, d: number, eave: number, peak: number, col: number) {
  for (const s of sides) {
    b.at(0, 0, 0, s * rightAngle, () =>
      b.face(
        'matt',
        col,
        [-d / 2, eave, w / 2],
        [d / 2, eave, w / 2],
        [d / 2, peak, 0],
        [-d / 2, peak, 0],
      ),
    )
  }
}

/**
 * A company house in outline: body, roof, porch and flue on their stones. It stands in where the
 * Blender models (tools/scenery/town/house.py) have not loaded, and in tests that load no files.
 */
export function camphouse(b: Workshop) {
  b.box('matt', b.pick(siding), 0, 2.13, 0, 6.28, 3.02, 6.1)
  for (const s of sides)
    b.at(0, 0, 0, s > 0 ? 0 : 2 * rightAngle, () =>
      b.face('matt', siding[0], [-3.14, 3.64, 3.05], [3.14, 3.64, 3.05], [0, 6.1, 3.05]),
    )
  gabled(b, 6.9, 6.6, 3.5, 6.2, roof)
  b.box('matt', 0x7d7264, 0, 0.58, 4, 6.1, 0.16, 1.9)
  b.beam('matt', roof, [0, 3.4, 3.05], [0, 2.84, 5.2], 0.06, 6.4)
  for (const x of [-2.94, -1.02, 1.02, 2.94]) b.box('matt', 0xd8d2c2, x, 1.75, 4.81, 0.11, 2.2, 0.11)
  for (const x of [-2.9, 0, 2.9])
    for (const z of [-2.8, 0, 2.8, 4.7]) b.box('granite', 0xa09383, x, -0.05, z, 0.42, 1.1, 0.42)
  for (let i = 0; i < 3; i++)
    b.box('matt', 0x7d7264, 0, 0.49 - 0.17 * i, 5.1 + 0.27 * i, 1.36, 0.05, 0.3)
  for (const s of sides)
    for (const x of [-1.93, 1.93]) b.box('metal', 0x2a2723, x, 2.28, s * 3.06, 0.86, 1.5, 0.04)
  b.box('matt', 0x7a4133, 0.4, 6.1, -0.6, 0.56, 1.6, 0.56)
}
