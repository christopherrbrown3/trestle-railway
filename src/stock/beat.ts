/**
 * The exhaust beat of a steam engine, shared by its sound (T9) and its stack (T8) so the
 * chuff and the puff land together. The drivers turn by `travel / radius` radians, as
 * `pose` in src/stock/index.ts turns every axle, and a two-cylinder double-acting engine
 * exhausts four times for each turn.
 */
export const DRIVER_RADIUS = 0.889
export const BEATS_PER_TURN = 4
/** Beats since travel 0. A beat falls each time its floor changes, in either direction. */
export function beatPhase(travel: number, radius = DRIVER_RADIUS) {
  return (travel * BEATS_PER_TURN) / (2 * Math.PI * radius)
}
