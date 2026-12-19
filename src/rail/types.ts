import type { Landscape } from '../world/types.ts'

/** Prototype metres, Y up. Position means centre of rail pair at running surface. */
export type Point = { x: number; y: number; z: number }
export type RailNode = Point & { id: string }
export type Structure = 'ground' | 'bridge' | 'tunnel'
/** How a bridge is built. A bridge without a style is a stone arch viaduct. */
export type BridgeStyle = 'arch' | 'steel' | 'timber'
export type Track = {
  id: string
  a: string
  b: string
  /** Absolute cubic control points. Omit both to make a straight. */
  c1?: Point
  c2?: Point
  structure: Structure
  /** Only on bridges. Absent means arch. */
  style?: BridgeStyle
}
export type Network = {
  nodes: RailNode[]
  tracks: Track[]
  /** Junction node ID to selected branch edge ID. */
  switches: Record<string, string>
}
export type Vehicle =
  | 'electric'
  | 'diesel'
  | 'coach'
  | 'boxcar'
  | 'flatbed'
  | 'northern'
  | 'northerntender'
  | 'daycoach'
  | 'observation'
  | 'widecab'
  | 'hopper'
  | 'emptyhopper'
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
export type Gauge = 'metre' | 'standard'
/** Track and clearance for one gauge. A layout's gauge never limits which trains run on it. */
export type GaugeProfile = {
  label: string
  /** Offered by production builds. See src/preview.ts. */
  ready: boolean
  /** Between the inner faces of the rail heads. */
  gauge: number
  /** Sleeper or tie length on plain track and at switches, and the spacing between them. */
  tie: number
  switchTie: number
  tieSpacing: number
  /** Half-widths of the ballast top and of its toe. */
  ballastTop: number
  ballastToe: number
  /** Clear half-width each side of the centre line, kept by structures and scenery. */
  clear: number
  /** Clear height above the rail top. */
  clearHeight: number
  /** Platform edge from the centre line. */
  platform: number
  /** Parallel track centres below which the rail tools note the spacing. */
  centres: number
  /** Radius below which the rail tools note a tight curve. */
  tightCurve: number
  /** Lands where this gauge carries catenary. */
  catenary: readonly Landscape[]
}
export const GAUGES: Readonly<Record<Gauge, Readonly<GaugeProfile>>> = {
  metre: {
    label: 'Metre gauge',
    ready: true,
    gauge: 1,
    tie: 2.05,
    switchTie: 2.36,
    tieSpacing: 0.67,
    ballastTop: 1.12,
    ballastToe: 1.69,
    clear: 2.2,
    clearHeight: 5.6,
    platform: 2.2,
    centres: 4.4,
    tightCurve: 16,
    catenary: ['alpine', 'plain'],
  },
  standard: {
    label: 'Standard gauge',
    ready: false,
    gauge: 1.435,
    tie: 2.59,
    switchTie: 2.9,
    tieSpacing: 0.5,
    ballastTop: 1.5,
    ballastToe: 2.25,
    clear: 2.6,
    clearHeight: 5.6,
    platform: 1.75,
    centres: 5,
    tightCurve: 45,
    catenary: [],
  },
}
/** The metre gauge of the five Swiss models. Track reads GAUGES once it follows the layout. */
export const GAUGE = GAUGES.metre.gauge
export const BRIDGE_STYLES: Readonly<Record<BridgeStyle, { label: string; ready: boolean }>> = {
  arch: {
    label: 'Arch',
    ready: true,
  },
  steel: {
    label: 'Steel',
    ready: false,
  },
  timber: {
    label: 'Timber',
    ready: false,
  },
}

export type Role = 'locomotive' | 'tender' | 'car'
export type Voice = 'electric' | 'diesel' | 'steam' | 'chime'
export type Stock = {
  /** Over couplers, or to the drawbar pin between an engine and its tender. */
  length: number
  /** Distance between the two body pivots. */
  wheelbase: number
  /** Top speed in m/s. */
  maxSpeed: number
  /** The gauge the model is built for. Its running gear follows the rails of any layout. */
  gauge: Gauge
  role: Role
  /** Offered by production builds. See src/preview.ts. */
  ready: boolean
  /** Tightest radius in metres at which it stays inside its layout's clearance. Soft notes only. */
  curve?: number
  /** The tender that always runs directly behind this engine. */
  tender?: Vehicle
  /** How far the pivot midpoint, which is the model origin, sits ahead of the length centre. */
  offset?: number
  /** Positions of extra guided trucks along x, relative to the origin. */
  trucks?: readonly number[]
  /** The model to load, when another vehicle shares it. */
  model?: Vehicle
  /** False hides the model's load. */
  load?: boolean
  voice?: Voice
}
export const STOCK: Readonly<Record<Vehicle, Readonly<Stock>>> = {
  electric: {
    length: 12,
    wheelbase: 6.6,
    maxSpeed: 21,
    gauge: 'metre',
    role: 'locomotive',
    ready: true,
    voice: 'electric',
  },
  diesel: {
    length: 10,
    wheelbase: 5.4,
    maxSpeed: 16,
    gauge: 'metre',
    role: 'locomotive',
    ready: true,
    voice: 'diesel',
  },
  coach: {
    length: 15,
    wheelbase: 10,
    maxSpeed: 22,
    gauge: 'metre',
    role: 'car',
    ready: true,
  },
  boxcar: {
    length: 10,
    wheelbase: 5.6,
    maxSpeed: 18,
    gauge: 'metre',
    role: 'car',
    ready: true,
  },
  flatbed: {
    length: 11,
    wheelbase: 6.4,
    maxSpeed: 18,
    gauge: 'metre',
    role: 'car',
    ready: true,
  },
  northern: {
    length: 19.2,
    wheelbase: 5.91,
    maxSpeed: 22,
    gauge: 'standard',
    role: 'locomotive',
    ready: false,
    curve: 45,
    tender: 'northerntender',
    offset: -0.26,
    trucks: [6.36, -5.95],
    voice: 'steam',
  },
  northerntender: {
    length: 14.07,
    wheelbase: 8.3,
    maxSpeed: 22,
    gauge: 'standard',
    role: 'tender',
    ready: false,
    curve: 45,
  },
  daycoach: {
    length: 25.9,
    wheelbase: 18.1,
    maxSpeed: 22,
    gauge: 'standard',
    role: 'car',
    ready: false,
    curve: 45,
  },
  observation: {
    length: 25.9,
    wheelbase: 18.1,
    maxSpeed: 22,
    gauge: 'standard',
    role: 'car',
    ready: false,
    curve: 45,
  },
  widecab: {
    length: 22.3,
    wheelbase: 17.45,
    maxSpeed: 18,
    gauge: 'standard',
    role: 'locomotive',
    ready: false,
    curve: 40,
    voice: 'chime',
  },
  hopper: {
    length: 15.5,
    wheelbase: 11,
    maxSpeed: 16,
    gauge: 'standard',
    role: 'car',
    ready: false,
    curve: 30,
  },
  emptyhopper: {
    length: 15.5,
    wheelbase: 11,
    maxSpeed: 18,
    gauge: 'standard',
    role: 'car',
    ready: false,
    curve: 30,
    model: 'hopper',
    load: false,
  },
}
