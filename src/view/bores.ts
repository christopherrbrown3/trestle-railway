import type { Cursor, RailGraph } from '../rail/index.ts'
import type { Train } from '../rail/types.ts'
import { STOCK } from '../rail/types.ts'
import { clamp, max, min } from '../world/math.ts'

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
/** Metres of train outside a mouth that are worth a look, and how long an empty one is watched. */
const SHOWN = 5
const PATIENCE = 8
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

/**
 * Where Follow stands: outside a mouth, or in the cab when neither mouth has anything to show.
 * `settled` once it has turned back on its way, so that a hand on the throttle cannot send it to
 * and fro over the hill.
 */
export type Watch = { place: Mouth | 'cab'; settled: boolean }

/** `cuts` for a lens that is at the other mouth at once, and so stays while there is a train to see. */
export function watch(train: Train, { at, length }: Bored, prior?: Watch, cuts = false): Watch {
  const crossing = cuts ? 0 : CROSSING
  // The engine is measured from its middle.
  const nose = STOCK[train.vehicles[0]].length / 2
  const { speed } = train
  const mouths = {
    /** Metres of train outside, and seconds until enough of it is. */
    back: { out: lengthOf(train) - nose - at, pace: -speed },
    front: { out: at + nose - length, pace: speed },
  }
  const wait = ({ out, pace }: { out: number; pace: number }) =>
    out >= SHOWN ? 0 : pace > 0 ? (SHOWN - out) / pace : Infinity
  const to = (place: Watch['place'], settled = !!prior?.settled): Watch => ({ place, settled })

  if (!prior || prior.place === 'cab') {
    // Out of the cab only for something to see, and not for a train that stands at the brink.
    const enough = prior ? SHOWN + 4 : SHOWN
    // Nor for a mouth the lens would leave at once, over a hill with no train in the picture.
    const leaving = (other: Mouth) => mouths[other].out < enough && wait(mouths[other]) <= crossing
    if (mouths.back.out >= enough && !leaving('front')) return to('back')
    if (mouths.front.out >= enough && !leaving('back')) return to('front')
    return to('cab')
  }
  const { place } = prior
  const other = place === 'back' ? 'front' : 'back'
  if (mouths[place].out >= (cuts ? 1 : SHOWN)) {
    // Set off in time to be there first, though not before the engine is well inside.
    const inside = place === 'back' ? at > length * 0.35 : at < length
    const { out, pace } = mouths[other]
    const due = cuts ? out >= SHOWN && pace > 0 : out < SHOWN && wait(mouths[other]) <= crossing
    return to(!prior.settled && inside && due ? other : place)
  }
  if (wait(mouths[place]) <= PATIENCE) return prior
  // Not back to a tail that will be gone before the train has stopped or the lens is there.
  const { out, pace } = mouths[other]
  const lasts = out + min(0, pace) * max(0, crossing - 1.5) >= SHOWN + 4
  if (lasts || (pace > 0 && wait(mouths[other]) <= PATIENCE)) return to(other, true)
  return to('cab')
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
