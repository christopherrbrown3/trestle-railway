import type { Cursor, RailGraph } from '../rail/index.ts'
import type { Train } from '../rail/types.ts'
import { STOCK } from '../rail/types.ts'
import { abs, clamp, max, min } from '../world/math.ts'

// Follow stays outside a short tunnel. It watches the coaches go in, crosses the hill and has the
// engine come out towards it, where a ride through the bore would show a dark wall for as long.

/** A train that fills this much of a tunnel shows at one mouth or the other nearly all the while. */
const FILLS = 1 / 1.5
/** Metres of tunnel that are worth it. The engine is through a shorter one before the lens is over. */
const SHORTEST = 100
/** How far outside a mouth the lens waits, and from how far off the engine it eases to a stop. */
const PORCH = 4
const EASE = 15
/** Seconds the lens takes to cross from one mouth to the other. */
export const CROSSING = 4.5
/** Metres between looks for the ends of a tunnel, and the longest that is looked for. */
const STEP = 2
const LONGEST = 400

/** Where an engine is in a tunnel: metres past the mouth at its back, and the tunnel's length. */
export type Bored = { at: number; length: number }
export type Mouth = 'back' | 'front'

const bored = (graph: RailGraph, cursor: Cursor) =>
  graph.span(cursor.track).track.structure === 'tunnel'

/** The tunnels of one railroad, measured once each. */
export class Bores {
  private readonly graph: RailGraph
  private readonly known = new Map<string, { before: number; length: number }>()
  constructor(graph: RailGraph) {
    this.graph = graph
  }

  /** The tunnel the engine is in or about to enter or has just left. */
  near(cursor: Cursor): Bored | undefined {
    const { graph } = this
    for (const reach of [0, EASE, -EASE]) {
      const spot = graph.offset(cursor, reach)
      if (!bored(graph, spot)) continue
      const key = `${spot.track},${spot.dir}`
      let tunnel = this.known.get(key)
      if (!tunnel) {
        const start = { ...spot, s: spot.dir > 0 ? 0 : graph.length(spot.track) }
        const end = (way: number) => {
          let d = 0
          while (d < LONGEST && bored(graph, graph.offset(start, way * (d + STEP)))) d += STEP
          return d
        }
        const before = end(-1)
        tunnel = { before, length: before + end(1) }
        this.known.set(key, tunnel)
      }
      const along = spot.dir > 0 ? spot.s : graph.length(spot.track) - spot.s
      return { at: tunnel.before + along - reach, length: tunnel.length }
    }
  }
}

const lengthOf = ({ vehicles }: Train) => vehicles.reduce((sum, v) => sum + STOCK[v].length, 0)

/** Whether enough of the train shows at the mouths of a tunnel to watch it from outside. */
export const shows = (train: Train, { length }: Bored) =>
  length >= SHORTEST && length * FILLS <= lengthOf(train)

/** The mouth to watch. Behind the engine, as long as coaches go in there and time is left to cross. */
export function mouthOf(train: Train, { at, length }: Bored, prior?: Mouth): Mouth {
  const leave = max(length * 0.35, min(lengthOf(train), length - abs(train.speed) * (CROSSING + 1)))
  // A train that shunts to and fro there does not send the lens back each time.
  return at > leave - (prior === 'front' ? 20 : 0) ? 'front' : 'back'
}

/** How far ahead of the engine the lens looks, to come to rest outside a mouth and set off again. */
export function lagOf({ at, length }: Bored, mouth: Mouth) {
  // Both ends are alike, seen from the mouth outward.
  const out = mouth === 'back' ? -at : at - length
  const span = 2 * (EASE - PORCH)
  const t = clamp((EASE - out) / span)
  const held = out >= EASE ? out : EASE - span * (t - (t * t) / 2)
  return mouth === 'back' ? out - held : held - out
}
