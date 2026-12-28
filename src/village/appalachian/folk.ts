/** The townspeople of Laurel Gap, in the order a seed picks them. */
export const FOLK = ['agent', 'miner', 'lady', 'child', 'trackman', 'traveller'] as const
export type Folk = (typeof FOLK)[number]

/** Who stands at a placement with this seed. */
export const folkOf = (seed = 1): Folk => FOLK[Math.abs(Math.trunc(seed)) % FOLK.length]
/** The nearest seed at or below this one that brings that person. */
export const seedFor = (who: Folk, seed: number) => seed - (seed % FOLK.length) + FOLK.indexOf(who)
