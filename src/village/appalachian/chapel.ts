import { sides, type Workshop } from '../workshop.ts'
import { gabled } from './camphouse.ts'

const white = 0xd9d6cb
const slate = 0x596067

/**
 * The chapel in outline. It stands in where the Blender model (tools/scenery/town/chapel.py) has
 * not loaded, and in tests that load no files.
 */
export function chapel(b: Workshop) {
  b.box('granite', 0xa09383, 0, 0.05, 0, 6.9, 1.1, 10.4)
  b.box('granite', 0xa09383, 0, 0.05, 5.23, 3, 1.1, 3)
  b.box('matt', white, 0, 2.74, 0, 6.8, 4.23, 10.3)
  for (const s of sides)
    b.at(0, 0, 0, s > 0 ? 0 : Math.PI, () =>
      b.face('matt', white, [-3.4, 4.85, 5.15], [3.4, 4.85, 5.15], [0, 7.7, 5.15]),
    )
  gabled(b, 7.5, 10.9, 4.6, 7.8, 0x5b6062)
  b.box('matt', white, 0, 4.25, 5.23, 2.9, 7.26, 2.9)
  b.box('matt', white, 0, 9.3, 5.23, 2.6, 2.9, 2.6)
  b.at(0, 0, 5.23, 0, () =>
    b.turn(
      'matt',
      slate,
      0,
      0,
      0,
      [
        [10.8, 1.58],
        [11.4, 1.2],
        [15, 0.03],
        [15.02, 0],
      ],
      8,
    ),
  )
  b.box('metal', 0x2a2723, 0, 15.5, 5.23, 0.06, 0.7, 0.05)
  b.box('matt', 0x6a3930, 0, 1.75, 6.7, 1.7, 2.2, 0.04)
  for (let i = 0; i < 4; i++)
    b.box('granite', 0xc9bda6, 0, 0.27 - 0.17 * i, 7.18 + 0.36 * i, 2.7, 0.8, i ? 0.4 : 1)
  for (const s of sides)
    for (const z of [-3.78, -1.26, 1.26, 3.78])
      b.box('metal', 0x2a2723, s * 3.41, 2.5, z, 0.04, 2.2, 0.88)
}
