import type { Alignment, Field } from '../world/field.ts'
import { abs, hypot, max, min } from '../world/math.ts'
import { roadbed } from './engineering.ts'

// The chase camera looks round trees, ledges and hills by swinging or climbing. A bridge is longer
// than any swing and its deck higher than most climbs, so the lens stays on the train's side of it.

type Spot = { x: number; y: number; z: number }
/** A short length of a bridge, looking along it from its middle. */
type Bay = {
  x: number
  y: number
  z: number
  /** The way along it, level and one metre long. */
  u: number
  v: number
  /** Half its width at the deck, and the ground beneath it from the rail, in metres. */
  half: number
  foot: number
  /** Its length along the bridge. */
  long: number
}
type Bridge = { bays: Bay[]; x0: number; x1: number; z0: number; z1: number }

/** Metres of bridge in a bay. */
const BAY = 3
/** How near a lens may come to a bridge, in metres. */
export const ELBOW = 2
/** The top of the handrails from rail top. */
const RAILING = 0.8
/** A bridge has its rails this far above a train that passes under it, in metres. */
const HEADROOM = 3
/** How much wider the towers stand for each metre down, on either side. */
const RAKE = 0.15

/** The underside of a stone viaduct from rail top, as src/view/engineering.ts builds it. */
function arches(length: number) {
  const span = length / max(1, Math.round(length / 16.5))
  const pier = min(1.47, span * 0.19)
  const radius = span / 2 - pier
  return (s: number) => {
    const off = (s % span) - span / 2
    return abs(off) < radius ? Math.sqrt(radius * radius - off * off) - radius - 2.48 : -Infinity
  }
}

export class Spans {
  private readonly bridges: Bridge[] = []
  private readonly tall: number

  constructor(field: Field, graph: Alignment) {
    const { clear, clearHeight, ballastToe } = field.profile
    this.tall = clearHeight
    for (const track of field.layout.network.tracks) {
      if (track.structure !== 'bridge') continue
      const { length, sample } = roadbed(graph, track)
      const half = track.style === 'timber' ? ballastToe + 1.75 : clear + 0.5
      // A stone viaduct is open between its piers, and trains pass through its arches.
      const stone = !track.style || track.style === 'arch'
      const count = Math.ceil(length / (stone ? BAY / 2 : BAY))
      const openings = arches(length)
      const bays = Array.from({ length: count }, (_, i): Bay => {
        const s = ((i + 0.5) * length) / count
        const { origin, side } = sample(s)
        const { x, y, z } = origin
        const ground = min(-3, field.at(x, z) - y)
        const foot = stone ? max(ground, openings(s)) : ground
        return { x, y, z, u: side.z, v: -side.x, half, long: length / count, foot }
      })
      const reach = half + ELBOW + BAY
      const deep = RAKE * max(...bays.map((bay) => -bay.foot))
      const xs = bays.map((bay) => bay.x),
        zs = bays.map((bay) => bay.z)
      this.bridges.push({
        bays,
        x0: min(...xs) - reach - deep,
        x1: max(...xs) + reach + deep,
        z0: min(...zs) - reach - deep,
        z1: max(...zs) + reach + deep,
      })
    }
  }

  /** Whether any of these places on the line lies under a bridge that a train can pass beneath. */
  passes(line: readonly Spot[]) {
    return this.bridges.some(({ bays, x0, x1, z0, z1 }) =>
      line.some(
        ({ x, y, z }) =>
          x > x0 &&
          x < x1 &&
          z > z0 &&
          z < z1 &&
          bays.some((bay) => bay.y > y + HEADROOM && hypot(bay.x - x, bay.z - z) < bay.half + BAY),
      ),
    )
  }

  /**
   * How much of the way from the train to the lens is free of bridges, from 0 to 1. The towers count
   * as a wall from the deck to the ground: a lens behind them would see the train through a fence.
   * Over the deck there has to be room for a train, unless the lens looks from a train as high.
   * `above` counts only bridges the train runs beneath.
   */
  free(train: Spot, lens: Spot, above = false) {
    const dx = lens.x - train.x,
      dy = lens.y - train.y,
      dz = lens.z - train.z
    let free = 1
    for (const { bays, x0, x1, z0, z1 } of this.bridges) {
      if (min(train.x, lens.x) > x1 || max(train.x, lens.x) < x0) continue
      if (min(train.z, lens.z) > z1 || max(train.z, lens.z) < z0) continue
      for (const { x, y, z, u, v, half, foot, long } of bays) {
        if (above && y < train.y + HEADROOM) continue
        const ax = train.x - x,
          az = train.z - z
        const top = train.y > y ? RAILING : this.tall + ELBOW
        const along = ax * u + az * v,
          across = az * u - ax * v
        const run = dx * u + dz * v,
          off = dz * u - dx * v
        const up = train.y - y
        let enter = 0,
          leave = free
        /** Keep the stretch of the line on which `from + by * t` is not above zero. */
        const within = (from: number, by: number) => {
          if (abs(by) < 1e-9) return from <= 0
          const t = -from / by
          if (by > 0) leave = min(leave, t)
          else enter = max(enter, t)
          return enter < leave
        }
        const wide = half + ELBOW
        if (
          within(up - top, dy) &&
          within(foot - up, -dy) &&
          within(along - long / 2 - ELBOW, run) &&
          within(-along - long / 2 - ELBOW, -run) &&
          within(across - wide + RAKE * up, off + RAKE * dy) &&
          within(-across - wide + RAKE * up, -off + RAKE * dy)
        )
          free = enter
      }
    }
    return free
  }
}
