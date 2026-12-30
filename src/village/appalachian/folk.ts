/** The townspeople of Laurel Gap, in the order a seed picks them. The collier is a second miner. */
export const FOLK = ['agent', 'miner', 'lady', 'child', 'trackman', 'traveller', 'collier'] as const
export type Folk = (typeof FOLK)[number]

// Boards saved before the collier came keep their people: only every other miner is the new one.
const ROUND = 12
const COLLIER = 7

/** Who stands at a placement with this seed. */
export function folkOf(seed = 1): Folk {
  const n = Math.abs(Math.trunc(seed)) % ROUND
  return n === COLLIER ? 'collier' : FOLK[n % (FOLK.length - 1)]
}
/** A seed close to this one that brings that person. */
export const seedFor = (who: Folk, seed: number) =>
  seed - (seed % ROUND) + (who === 'collier' ? COLLIER : FOLK.indexOf(who))
