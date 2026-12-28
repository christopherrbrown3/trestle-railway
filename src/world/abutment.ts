import { clamp, hypot, max, min } from './math.ts'

// The plan of the sandstone abutment of tools/scenery/abutment.py, for all that has to make room
// for it: the ground is cut to it, ledges stop beside it and src/view/bridges/steel.ts sets it.
// `side` is metres across from the middle of the track and `out` metres along it, away from the
// bank, both from the middle of the bearings.

/** From the end of the bridge to the middle of the bearings. */
export const bearingAt = (length: number) => min(2.45, length * 0.18)
/** The front of the wall under the bearings, how far back its parapets run and how wide they stand. */
const FRONT = 1.22
const BACK = -4.1
const HALF = 3.82
/** Where the front of a wing meets the ground beyond it, and its thickness. */
const TIP = { side: 7.3, out: -1.5 }
const THICK = 0.85
/** The tops of the four steps of a wing, from rail top. */
export const STEPS = [-1, -1.9, -2.8, -3.7]

/** How far out the front of the masonry stands at this distance across. */
export function frontAt(side: number) {
  const t = clamp((Math.abs(side) - HALF) / (TIP.side - HALF))
  return FRONT + (TIP.out - FRONT) * t
}
/** The top of what holds the bank back at this distance across, from rail top. */
export function topAt(side: number) {
  const t = (Math.abs(side) - HALF) / (TIP.side - HALF)
  return t <= 0 ? -0.5 : STEPS[min(STEPS.length - 1, Math.floor(t * STEPS.length))]
}
/** Metres from the nearest masonry, seen from above. Nothing inside it is nearer than 0. */
export function clearOf(side: number, out: number) {
  const s = Math.abs(side)
  const body = hypot(max(0, s - HALF), max(0, out - FRONT, BACK - out))
  const dx = TIP.side - HALF,
    dz = TIP.out - FRONT
  const t = clamp(((s - HALF) * dx + (out + THICK / 2 - FRONT) * dz) / (dx * dx + dz * dz))
  const wing = hypot(s - HALF - t * dx, out + THICK / 2 - FRONT - t * dz) - THICK / 2
  return max(0, min(body, wing))
}
