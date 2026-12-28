import { sides, type Workshop } from '../workshop.ts'

const brick = 0x8a4a38
const stone = 0xc9bda6
const green = 0x4a6350

/**
 * The company store in outline. It stands in where the Blender model (tools/scenery/town/store.py)
 * has not loaded, and in tests that load no files.
 */
export function store(b: Workshop) {
  b.box('granite', 0xa09383, 0, -0.05, 0, 7.3, 1.1, 9.26)
  b.box('matt', brick, 0, 3.55, 0, 7.24, 6.4, 9.2)
  b.box('matt', brick, 0, 7.3, 4.5, 7.3, 1.1, 0.3)
  b.box('lime', stone, 0, 6.8, 0, 7.5, 0.12, 9.4)
  b.box('matt', 0xd9d0b8, 0, 7.4, 4.68, 4.6, 0.5, 0.06)
  b.box('metal', 0x2a2723, 0, 1.96, 4.61, 6.2, 2.9, 0.04)
  b.box('matt', 0x7d7264, 0, 0.42, 5.6, 7.36, 0.18, 2)
  b.beam('matt', 0x6c5a52, [0, 3.62, 4.6], [0, 3.02, 6.9], 0.06, 7.6)
  for (const x of [-3.4, -1.3, 1.3, 3.4]) {
    b.box('matt', green, x, 1.7, 6.43, 0.15, 2.4, 0.15)
    b.box('granite', 0xa09383, x, -0.12, 6.43, 0.36, 0.92, 0.32)
  }
  b.box('matt', 0x7d7264, 0, 0.3, 6.75, 2.4, 0.05, 0.32)
  b.box('matt', 0x7d7264, 0, 0.13, 7.02, 2.4, 0.05, 0.32)
  for (const x of [-2.42, -0.81, 0.81, 2.42])
    for (const s of sides) b.box('metal', 0x2a2723, x, 5.1, s * 4.61, 0.94, 1.8, 0.04)
}
