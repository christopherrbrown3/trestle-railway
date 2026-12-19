import type { Gauge, Network, Train } from '../rail/types.ts'

export type Landscape = 'alpine' | 'plain' | 'winter' | 'appalachian'
/** The scenery tray groups kinds by theme. Old West and City have no kinds yet. */
export type Theme = 'alpine' | 'appalachian' | 'oldwest' | 'city' | 'shared'
/** Each land's own scenery theme. `ready` lands are offered by production builds (src/preview.ts). */
export const LANDS: Readonly<Record<Landscape, { theme: Theme; ready: boolean }>> = {
  alpine: {
    theme: 'alpine',
    ready: true,
  },
  plain: {
    theme: 'alpine',
    ready: true,
  },
  winter: {
    theme: 'alpine',
    ready: true,
  },
  appalachian: {
    theme: 'appalachian',
    ready: false,
  },
}
/** Every kind of scenery. The plates in public/scenery.png follow this order, so append new kinds. */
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
  'oak',
  'maple',
  'poplar',
  'laurel',
  'outcrop',
  'coalpile',
  'depot',
  'tipple',
  'camphouse',
  'store',
  'chapel',
  'tank',
  'signal',
  'mailcart',
  'crossbuck',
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
  /** The file format. `encodeLayout` writes the lowest format that holds the layout. */
  version: 1 | 2
  name: string
  land: Landscape
  /** Track gauge. Absent means metre. Any train runs on either gauge. */
  gauge?: Gauge
  seed: number
  width: number
  depth: number
  network: Network
  trains: Train[]
  pieces: Placement[]
  strokes: Stroke[]
  lanes?: { width: number; points: [number, number][] }[]
}
