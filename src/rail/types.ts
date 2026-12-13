/** Prototype metres, Y up. Position means centre of rail pair at running surface. */
export type Point = { x: number; y: number; z: number }
export type RailNode = Point & { id: string }
export type Structure = 'ground' | 'bridge' | 'tunnel'
export type Track = {
  id: string
  a: string
  b: string
  /** Absolute cubic control points. Omit both to make a straight. */
  c1?: Point
  c2?: Point
  structure: Structure
}
export type Network = {
  nodes: RailNode[]
  tracks: Track[]
  /** Junction node ID to selected branch edge ID. */
  switches: Record<string, string>
}
export type Vehicle = 'electric' | 'diesel' | 'coach' | 'boxcar' | 'flatbed'
export type Cursor = {
  track: string
  /** Distance along the track from node a, in metres. */
  s: number
  /** Locomotive nose orientation relative to increasing s. */
  dir: 1 | -1
}
export type Train = {
  id: string
  name: string
  vehicles: Vehicle[]
  color: string
  /** Centre of leading locomotive. */
  cursor: Cursor
  /** Track IDs outward from the locomotive on each side, nearest first. */
  route?: { behind: string[]; ahead: string[] }
  /** Signed m/s. */
  speed: number
  /** Controller setting, 0 to 1. */
  throttle: number
  direction: 1 | -1
  brake: boolean
  lights: boolean
}
export const GAUGE = 1
/** Length over couplers, distance between bogie pivots, m/s limit. */
export const STOCK = {
  electric: { length: 12, wheelbase: 6.6, maxSpeed: 21 },
  diesel: { length: 10, wheelbase: 5.4, maxSpeed: 16 },
  coach: { length: 15, wheelbase: 10, maxSpeed: 22 },
  boxcar: { length: 10, wheelbase: 5.6, maxSpeed: 18 },
  flatbed: { length: 11, wheelbase: 6.4, maxSpeed: 18 },
} as const satisfies Record<Vehicle, { length: number; wheelbase: number; maxSpeed: number }>
