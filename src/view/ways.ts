import type { Vector3 } from 'three'
import { bearingAt, clearOf } from '../world/abutment.ts'
import type { Alignment, Field } from '../world/field.ts'
import { hypot, min } from '../world/math.ts'
import { roadbed } from './engineering.ts'
import type { Frame } from './parts.ts'

type Way = { x: number; y: number; z: number; ahead: Vector3; bored: boolean }

const CELL = 8
/** Beyond this nothing asks how far a rail is. */
const FAR = 14

/**
 * Where the rails run, with their height. `Field.rail` gives the distance across to a rail
 * wherever it runs, so the ground beneath a viaduct or on the hill over a tunnel counts as
 * beside the track. Rock and plants there are in nobody's way.
 */
/** A cell's number. Asked for at every spot where something might grow, so no text is built. */
const keyOf = (i: number, j: number) => (i + 4096) * 8192 + j + 4096

export class Ways {
  private readonly cells = new Map<number, Way[]>()
  /** The abutments of steel bridges, each looking out along its bridge. */
  private readonly abutments: Frame[] = []
  /** The middle of every timber trestle, metre by metre, and half its width. */
  private readonly trestles: Vector3[] = []
  private readonly deck: number
  private readonly tall: number
  constructor(field: Field, graph: Alignment) {
    this.tall = field.profile.clearHeight + 1
    this.deck = field.profile.ballastToe + 1.75
    for (const track of field.layout.network.tracks) {
      const { sample, length } = roadbed(graph, track)
      if (track.structure === 'bridge' && track.style === 'steel') {
        const inset = bearingAt(length)
        this.abutments.push(sample(inset), sample(length - inset, -1))
      }
      if (track.structure === 'bridge' && track.style === 'timber')
        for (let i = 0; i <= length; i++) this.trestles.push(sample(i).origin)
      const n = Math.ceil(length)
      for (let i = 0; i <= n; i++) {
        const { origin, ahead } = sample((i / n) * length)
        const { x, y, z } = origin
        const key = keyOf(Math.floor(x / CELL), Math.floor(z / CELL))
        const way = { x, y, z, ahead, bored: track.structure === 'tunnel' }
        const cell = this.cells.get(key)
        if (cell) cell.push(way)
        else this.cells.set(key, [way])
      }
    }
  }
  /**
   * Metres across to the nearest rail with trains that pass between the heights `y` and `top`,
   * or 1000 when there is none near. `bored` asks for tunnels only.
   */
  gap(x: number, y: number, z: number, top = y, bored = false) {
    let least = 1000
    const i = Math.floor(x / CELL),
      j = Math.floor(z / CELL)
    for (let b = j - 2; b <= j + 2; b++)
      for (let a = i - 2; a <= i + 2; a++)
        for (const way of this.cells.get(keyOf(a, b)) ?? []) {
          if (top < way.y - 0.9 || y > way.y + this.tall || (bored && !way.bored)) continue
          least = min(least, hypot(way.x - x, way.z - z))
        }
    return least <= FAR ? least : 1000
  }
  /**
   * Metres across from the nearest masonry of a steel bridge or timber of a trestle that stands as
   * low as `y`, and 0 within it.
   */
  built(x: number, y: number, z: number) {
    let least = 1000
    for (const { origin: p, side, ahead } of this.abutments) {
      if (y >= p.y) continue
      const dx = x - p.x,
        dz = z - p.z
      if (dx * dx + dz * dz < 20 * 20)
        least = min(least, clearOf(dx * side.x + dz * side.z, dx * ahead.x + dz * ahead.z))
    }
    if (least === 0) return 0
    // Compare squared distances to the deck samples. Only the nearest one needs a square root.
    const deckSquared = this.deck * this.deck
    let distanceSquared = Infinity
    for (const p of this.trestles) {
      if (y >= p.y) continue
      const dx = p.x - x,
        dz = p.z - z
      const squared = dx * dx + dz * dz
      if (squared <= deckSquared) return 0
      distanceSquared = min(distanceSquared, squared)
    }
    return min(least, Math.sqrt(distanceSquared) - this.deck)
  }
  /**
   * The spot on the nearest open line that ground at `x`, `y`, `z` lies beside, how far across it
   * is from there and on which side: 1 for the right of the way the track was laid, -1 for the left.
   */
  beside(x: number, y: number, z: number) {
    let least = 6,
      near: Way | undefined
    const i = Math.floor(x / CELL),
      j = Math.floor(z / CELL)
    for (let b = j - 1; b <= j + 1; b++)
      for (let a = i - 1; a <= i + 1; a++)
        for (const way of this.cells.get(keyOf(a, b)) ?? []) {
          if (way.bored || Math.abs(y - way.y) > 1.6) continue
          const d = hypot(way.x - x, way.z - z)
          if (d < least) {
            least = d
            near = way
          }
        }
    if (!near) return
    const { ahead } = near
    const dx = x - near.x,
      dz = z - near.z
    const along = dx * ahead.x + dz * ahead.z,
      lateral = dz * ahead.x - dx * ahead.z
    return {
      x: near.x + ahead.x * along,
      y: near.y + ahead.y * along,
      z: near.z + ahead.z * along,
      ahead,
      across: Math.abs(lateral),
      side: Math.sign(lateral) || 1,
    }
  }
}
