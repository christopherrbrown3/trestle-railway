import type { Workshop } from '../workshop.ts'

/**
 * The searchlight signal in outline: mast, two heads, ladder and relay case. It stands in where
 * the Blender model (tools/scenery/trackside/searchlight.py) has not loaded.
 */
export function signal(b: Workshop) {
  const paint = 0x9fa4a4
  const black = 0x1c1c1e
  b.box('lime', 0x978f81, 0, -0.08, 0, 0.8, 0.44, 0.8)
  b.post('metal', paint, 0, 0.14, 0, 5.95, 0.07, 8)
  for (const y of [5.42, 3.56]) {
    b.at(0.41, y, 0.087, 1.36, () => {
      b.at(0, 0, 0, 0, () => b.post('metal', black, 0, 0, 0, 0.03, 0.455, 16), Math.PI / 2)
      b.box('metal', black, 0, 0, -0.16, 0.27, 0.35, 0.28)
      b.box('metal', black, 0, 0.13, 0.16, 0.24, 0.03, 0.28)
    })
  }
  for (const z of [-0.2, 0.2]) b.box('metal', paint, -0.6, 2.73, z, 0.03, 5.38, 0.03)
  for (let y = 0.6; y < 5; y += 0.61) b.box('metal', paint, -0.6, y, 0, 0.02, 0.02, 0.4)
  b.box('metal', paint, -0.32, 4.42, 0, 0.48, 0.05, 0.74)
  b.box('metal', paint, 0.8, 0.78, -0.14, 0.66, 1.17, 0.46)
  b.box('metal', paint, 0.8, 1.4, -0.14, 0.73, 0.07, 0.53)
}
