import { laurelgapHeight } from './laurelgap.ts'
import { abs, clamp, fbm, hypot, max, min, mix, noise, sin, smooth } from './math.ts'
import type { Landscape } from './types.ts'

/** The water table is zero. The gorge opens into a little lake upstream. */
export function watercourse(z: number) {
  // The head of the lake turns behind a rocky spur before the back of the
  // model. The stream stays open right to the edge of the board.
  const center = 11 + sin(z * 0.035) * 10 + sin(z * 0.077 + 1) * 3.3 - 30 * smooth(-117, -151, z)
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
  if (land === 'winter') return winterHeight(x, z)
  if (land === 'appalachian') return laurelgapHeight(x, z)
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
  if (z < -106) {
    const spur = peak(24, -145, 56, 40, 31)
    const crook = peak(-19, -128, 42, 39, 28)
    h += max(spur, crook) * smooth(0, 17, bank) * smooth(-106, -128, z)
  }
  return h
}

/** Two glacial basins drain in opposite directions. A saddle between them
 * leaves a level floor under the central arch and high shelves at its ends. */
function winterHeight(x: number, z: number) {
  const drift = fbm(x / 37 + 12, z / 38 - 11)
  const crags = fbm(x / 13 - 7, z / 14 + 3, 3)
  const grain = noise(x / 4, z / 4)
  const u = x + drift * 9 + crags * 3
  const v = z + noise(x / 35 + 22, z / 31) * 6 + crags * 2
  const terrace = 8 + smooth(49, -123, z) * 12 + smooth(5, 118, x) * smooth(-80, 90, z) * 17
  const crest = (cx: number, cz: number, w: number, d: number, slant: number, height: number) => {
    const r = hypot((u - cx + (v - cz) * slant) / w, (v - cz) / d)
    return height * max(0, 1 - r) ** 1.38
  }
  const rock = max(
    // Black Fell encloses the western lake and carries the bore.
    crest(-222, -17, 52, 97, 0.05, 64),
    crest(-241, 29, 63, 62, -0.28, 46),
    crest(-196, -135, 88, 79, -0.38, 62),
    // Broken ridge above the chalet terrace and the high pass.
    crest(-108, -147, 83, 78, 0.52, 51),
    crest(-51, -125, 66, 90, -0.36, 46),
    crest(5, -148, 86, 119, -0.34, 86),
    crest(72, -163, 65, 72, -0.25, 49),
    // Open the northern inlet between the crags.
    crest(197, -156, 68, 81, 0.37, 72),
    crest(232, -33, 55, 110, -0.23, 49),
    crest(215, 122, 78, 71, 0.37, 28),
    crest(-13, 134, 46, 84, -0.29, 21),
    crest(-218, 151, 81, 59, 0.2, 31),
  )
  let h = terrace + drift * 5 + crags * 1.6 + grain * 0.29 + rock
  h += smooth(7, 35, rock) * (crags * 8 + grain * 1.7)
  // Broader ledges above the ice keep the eastern line open to the lake.
  // The north side steps down in bands. Black Fell stays intact above the bore.
  const eastRim = (hypot((x - 130) / 91, (z + 20) / 89) - 1) * 89
  const bench = 8 + max(0, x - 33) * 0.05 + max(0, z + 55) * 0.05 * smooth(160, 213, x)
  const rough = 1.6 * drift + 1.4 * crags + 0.25 * grain
  const shelf = bench + max(0, eastRim - 5) * 0.56 + rough
  h = mix(h, min(h, shelf), smooth(46, 7, abs(eastRim)) * smooth(8, 43, x) * smooth(63, 31, z))
  const westRim = hypot(x + 135, z + 24) - 85
  const bank = 16 + max(0, x + 214) * 0.052 + max(0, westRim - 4) * 0.49 + rough
  h = mix(h, min(h, bank), smooth(46, 9, abs(westRim)) * smooth(-24, -70, x) * smooth(-50, -82, z))
  const fan = smooth(12, 37, z) * smooth(92, 61, z) * smooth(54, 20, abs(x + 217))
  h = mix(h, min(h, 11 + max(0, 38 - z) * 0.5 + rough), fan)
  const high = Math.abs((x + z) * Math.SQRT1_2)
  const low = Math.abs((x - z) * Math.SQRT1_2)
  const ramp = smooth(8, 41, high)
  h = mix(
    h,
    8 + 17 * ramp + crags * 2.4 * ramp * (1 - ramp),
    smooth(90, 48, high) * smooth(52, 12, low),
  )
  h = mix(h, 8, smooth(15, 7, high) * smooth(70, 47, low))

  const lake = (cx: number, cz: number, w: number, d: number) =>
    (hypot((x - cx) / w, (z - cz) / d) - 1) * min(w, d)
  const brook = -86 + (z - 4) * 0.45 + 4 * sin((z - 47) * 0.06) + 1.8 * sin(z * 0.14)
  const inlet = 133 + 5 * sin((z + 90) * 0.089)
  const shore =
    min(
      lake(-134, -8, 61, 39),
      lake(-153, 10, 26, 25),
      max(abs(x - brook) - 8 - 1.5 * sin(z * 0.11) - 11 * smooth(96, 164, z), -z - 3),
      lake(134, -12, 60, 58),
      lake(176, 22, 21, 26),
      max(abs(x - inlet) - 11 - 2.1 * sin(z * 0.16), z + 32),
    ) +
    1.8 * drift +
    2.5 * crags +
    0.52 * grain
  // The two flat aprons hold the station platforms at exact rail elevation.
  const town = smooth(68, 47, abs(x + 138)) * smooth(27, 48, z) * smooth(114, 89, z)
  const yard = smooth(88, 66, abs(x - 117)) * smooth(49, 77, z) * smooth(148, 123, z)
  h = mix(h, 8, town)
  h = mix(h, 25, yard)
  const coast = mix(23, 12, max(town, yard))
  return mix(clamp(shore * 0.55, -5, 3), h, smooth(0, coast, shore))
}
