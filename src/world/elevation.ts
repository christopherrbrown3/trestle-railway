import { abs, clamp, fbm, hypot, max, min, mix, noise, sin, smooth } from './math.ts'
import type { Landscape } from './types.ts'

/** The water table is zero. The gorge opens into a little lake upstream. */
export function watercourse(z: number) {
  const center = 11 + sin(z * 0.035) * 10 + sin(z * 0.077 + 1) * 3.3
  const reach = 8.8 + 2.6 * sin(z * 0.081) + 22 * smooth(65, 8, abs(z + 23)) + 6 * smooth(99, 140, z)
  return { center, reach }
}
function cone(x: number, z: number, cx: number, cz: number, width: number, depth: number) {
  const d = hypot((x - cx) / width, (z - cz) / depth)
  return max(0, 1 - d) ** 1.25
}
/** The topographic model before cuts, foundations and the player's sculpting passes. */
export function elevation(x: number, z: number, land: Landscape) {
  if (land === 'plain') return 5
  const rough = fbm((x + 71) / 17, z / 17)
  const grain = fbm(x / 6, (z - 23) / 6, 3)
  const wide = fbm(x / 56 - 17, z / 56 + 6)
  const warpX = x + 8 * rough + 12 * wide
  const warpZ = z + 7 * noise(z / 24, x / 24)
  const peak = (cx: number, cz: number, w: number, d: number, h: number) =>
    cone(warpX, warpZ, cx, cz, w, d) * h
  const high = max(
    peak(-119, 21, 80, 76, 65),
    peak(-79, 4, 55, 47, 36),
    peak(-205, -132, 73, 85, 89),
    peak(-126, -141, 91, 90, 106),
    peak(-53, -143, 65, 60, 61),
    peak(87, -131, 75, 62, 75),
    peak(183, -133, 98, 94, 98),
    peak(245, -44, 60, 99, 49),
    peak(-247, 35, 48, 114, 65),
    peak(-190, 150, 107, 100, 46),
    peak(206, 149, 73, 80, 30),
    peak(-86, 104, 58, 52, 24),
  )
  const { center, reach } = watercourse(z)
  const bank = abs(x - center) - reach + 0.85 * rough + 0.58 * grain
  const near = smooth(-2, 3, bank)
  const cut = smooth(0, 30 + wide * 13 + rough * 6, bank)
  const meadow = 24 + 7 * wide + 2.7 * rough + 0.64 * grain - 6 * smooth(30, 116, -z)
  const lakeBed = clamp(bank * 0.5, -5, 1.5)
  const ledge = near * (1 - cut) * (max(0, rough * 6 + grain) + 1.35 * grain)
  let h = mix(lakeBed, meadow, cut) + ledge + high * near
  h += smooth(2, 30, high) * (6 * rough + 4.2 * grain + 1.1 * noise(x, z))
  // Open land around Lichtensee. A stepped meadow makes room for the village.
  const village = smooth(72, 40, abs(x - 120)) * smooth(80, 37, abs(z - 49))
  h = mix(h, 25.48 + 0.2 * rough + 0.3 * wide + 10 * smooth(38, -9, z), village)
  // Don't pinch the valley closed as it passes the two bridges.
  h = min(h, mix(0, 120, smooth(-0.5, 16, bank)) + max(0, grain))
  return h
}
