import type { Layout } from './types.ts'

/** Laurel Gap's ground before cuts and the player's sculpting. Flat until L1 shapes the valley. */
export function laurelgapHeight(_x: number, _z: number) {
  return 5
}

/**
 * Laurel Gap, the Appalachian layout: a standard-gauge board on Appalachian land. For now it is a
 * flat, empty stand-in that later pull requests can build and test against.
 */
export function laurelgap(): Layout {
  return {
    version: 2,
    name: 'Laurel Gap',
    land: 'appalachian',
    gauge: 'standard',
    seed: 1941,
    width: 600,
    depth: 420,
    network: { nodes: [], tracks: [], switches: {} },
    trains: [],
    pieces: [],
    strokes: [],
  }
}
