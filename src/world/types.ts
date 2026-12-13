import type { Network, Train } from '../rail/types.ts'

export type Landscape = 'alpine' | 'plain' | 'winter'
export const objects = [
  'pine',
  'larch',
  'birch',
  'boulder',
  'shrub',
  'station',
  'platform',
  'chalet',
  'church',
  'inn',
  'shed',
  'bench',
  'traveler',
  'luggage',
  'lamp',
  'fence',
  'van',
] as const
export type Kind = (typeof objects)[number]
/** The elevation of a placed object is relative to the ground directly underneath it. */
export type Placement = {
  id: string
  kind: Kind
  x: number
  z: number
  yaw: number
  scale: number
  lift: number
  seed: number
}
export type Stroke = {
  x: number
  z: number
  radius: number
  /** Absolute target for a flattening brush. */
  target?: number
  delta: number
}
export type Layout = {
  version: 1
  name: string
  land: Landscape
  seed: number
  width: number
  depth: number
  network: Network
  trains: Train[]
  pieces: Placement[]
  strokes: Stroke[]
  lanes?: { width: number; points: [number, number][] }[]
}
