// The rolling-stock rig contract of section 2 in docs/expansions/appalachian.md, as data.
//
// Every stock file is built to these tables: the base file carries one set of named
// pivots and markers plus the middle and far levels, the detail file the full level,
// and `Chassis` rides only on running gear centred on the centre line. The rig, wheel
// and assets tests read them, the stand-in below builds a box-and-cylinder group from
// STOCK and the tables for the T7-T9 unit tests, and scripts/stock-stats.mjs reports
// the built files against the same budgets.

import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D } from 'three'
import { GAUGES, STOCK, type Vehicle } from '../../src/rail/types.ts'

/** One detail level's budget from 2.7.3: visible triangles and mesh draw calls. */
export type Level = { triangles: number; drawCalls: number }

/** A wheel-carrying node: the axle or driver, and the part it hangs from. */
export type Axle = { name: string; under: string }

export type Rig = {
  /** The rig of section 2.4: the bogie rig, or the articulated steam rig. */
  rig: 'bogie' | 'steam'
  /** The named pivot nodes. The runtime drives these and never a mesh. */
  pivots: readonly string[]
  /** The named marker nodes, from the markers table of 2.4. */
  markers: readonly string[]
  /** The trucks that follow the track, in rest order: the two body pivots first. */
  trucks: readonly string[]
  /** The wheel-carrying nodes, so the wheel test can walk them at any gauge. */
  axles: readonly Axle[]
  /** The finishes this vehicle may carry (2.5). */
  materials: readonly string[]
  /** The per-level budgets of 2.7.3. The single-level Swiss files predate the table. */
  budgets?: { full: Level; middle: Level; far: Level }
  /** The byte caps of the two files in MiB, from the map table of 2.7.3. */
  bytes?: { base: number; detail: number }
}

/** Every named node of a rig, the union the base file must carry exactly once. */
export function rigNodes(rig: Rig): readonly string[] {
  return [...rig.pivots, ...rig.markers]
}

const SWISS_PIVOTS = [
  'Body',
  'FrontBogie',
  'RearBogie',
  'FrontAxleA',
  'FrontAxleB',
  'RearAxleA',
  'RearAxleB',
] as const

const SWISS_AXLES: readonly Axle[] = [
  { name: 'FrontAxleA', under: 'FrontBogie' },
  { name: 'FrontAxleB', under: 'FrontBogie' },
  { name: 'RearAxleA', under: 'RearBogie' },
  { name: 'RearAxleB', under: 'RearBogie' },
]

const SWISS_TRUCKS = ['FrontBogie', 'RearBogie']

/** The cab fittings the Swiss electrics and diesel carry, as built. */
const SWISS_CAB = [
  'AirGauge',
  'BrakeGauge',
  'Speedometer',
  'ToggleL',
  'ToggleP',
  'Pilot0',
  'PilotBAT',
  'PilotLAMP',
  'PilotP',
  'PilotR',
  'PilotV',
]

const SWISS_LAMPS = ['FrontLampL', 'FrontLampR', 'FrontLampT', 'RearLampL', 'RearLampR', 'RearLampT']

/** The bogie rig of 2.4 with two axles a truck, for the cars and the Swiss stock. */
function bogie(markers: readonly string[], materials: readonly string[]): Rig {
  return {
    rig: 'bogie',
    pivots: [...SWISS_PIVOTS],
    markers,
    trucks: [...SWISS_TRUCKS],
    axles: SWISS_AXLES,
    materials,
  }
}

export const RIG: Readonly<Record<Vehicle, Rig>> = {
  electric: {
    ...bogie(
      ['Eye', ...SWISS_LAMPS],
      [
        'Alloy',
        'CeilingLights',
        'Chassis',
        'DialGlass',
        'Enamel',
        'FrontLights',
        'Glass',
        'Instruments',
        'PilotLights',
        'RearLights',
        'Satin',
      ],
    ),
    pivots: [...SWISS_PIVOTS, ...SWISS_CAB],
  },
  diesel: {
    ...bogie(
      ['Eye', ...SWISS_LAMPS],
      [
        'Alloy',
        'CeilingLights',
        'Chassis',
        'DialGlass',
        'Enamel',
        'FrontLights',
        'Glass',
        'Instruments',
        'PilotLights',
        'RearLights',
        'Satin',
      ],
    ),
    pivots: [...SWISS_PIVOTS, ...SWISS_CAB],
  },
  coach: bogie(
    ['Eye', 'PassengersA', 'PassengersB'],
    [
      'Alloy',
      'CeilingLights',
      'Chassis',
      'Enamel',
      'FrontLights',
      'Glass',
      'Interior',
      'RearLights',
      'Satin',
    ],
  ),
  boxcar: bogie(
    ['Eye'],
    ['Alloy', 'Chassis', 'Enamel', 'FrontLights', 'Larch', 'RearLights', 'Satin'],
  ),
  flatbed: bogie(
    ['Eye'],
    [
      'Alloy',
      'Bark',
      'Chassis',
      'Enamel',
      'FrontLights',
      'Heartwood',
      'Larch',
      'RearLights',
      'Satin',
    ],
  ),
  // The steam rig of 2.4: the drivers hang in the frame, the pilot and trailing
  // trucks follow their own points, and the valve gear hangs off the body. The body
  // bogie pivots stay empty; the pilot and trailing trucks carry their frames.
  northern: {
    rig: 'steam',
    pivots: [
      'Body',
      'FrontBogie',
      'RearBogie',
      'Driver1',
      'Driver2',
      'Driver3',
      'Driver4',
      'PilotTruck',
      'TrailingTruck',
      'PilotAxleA',
      'PilotAxleB',
      'TrailingAxleA',
      'TrailingAxleB',
      'SideRodR',
      'SideRodL',
      'MainRodR',
      'MainRodL',
      'MainRodREnd',
      'MainRodLEnd',
      'CrossheadR',
      'CrossheadL',
      'EccentricRodR',
      'EccentricRodL',
      'EccentricRodREnd',
      'EccentricRodLEnd',
      'ExpansionLinkR',
      'ExpansionLinkL',
      'ExpansionLinkREnd',
      'ExpansionLinkLEnd',
      'ExpansionLinkRDie',
      'ExpansionLinkLDie',
      'ReverseYoke',
      'ReverseYokeHanger',
      'ReverseYokeEnd',
      'ReachRod',
      'ReachRodEnd',
      'SwingLinkR',
      'SwingLinkL',
      'SwingLinkREnd',
      'SwingLinkLEnd',
      'BellCrankR',
      'BellCrankL',
      'BellCrankRIn',
      'BellCrankLIn',
      'BellCrankREnd',
      'BellCrankLEnd',
      'RadiusRodR',
      'RadiusRodL',
      'RadiusRodREnd',
      'RadiusRodLEnd',
      'CombinationLeverR',
      'CombinationLeverL',
      'CombinationLeverREnd',
      'CombinationLeverLEnd',
      'CombinationLeverRPin',
      'CombinationLeverLPin',
      'ValveStemR',
      'ValveStemL',
      'UnionLinkR',
      'UnionLinkL',
      'UnionLinkREnd',
      'UnionLinkLEnd',
    ],
    markers: [
      'Eye',
      'EyeTarget',
      'FrontLampT',
      'FrontLampL',
      'FrontLampR',
      'Stack',
      'CockR',
      'CockL',
      'Whistle',
      'FireboxGlow',
      'FrontCoupler',
      'RearCoupler',
      'Speedometer',
      'BoilerGauge',
      'BrakeGauge',
      'AirGauge',
      'WaterGlass',
      'Throttle',
      'Reverser',
      'BrakeValve',
      'CrankR',
      'CrankL',
      'EccentricR',
      'EccentricL',
    ],
    trucks: ['FrontBogie', 'RearBogie', 'PilotTruck', 'TrailingTruck'],
    axles: [
      { name: 'Driver1', under: 'Body' },
      { name: 'Driver2', under: 'Body' },
      { name: 'Driver3', under: 'Body' },
      { name: 'Driver4', under: 'Body' },
      { name: 'PilotAxleA', under: 'PilotTruck' },
      { name: 'PilotAxleB', under: 'PilotTruck' },
      { name: 'TrailingAxleA', under: 'TrailingTruck' },
      { name: 'TrailingAxleB', under: 'TrailingTruck' },
    ],
    materials: [
      'Alloy',
      'CeilingLights',
      'Chassis',
      'DialGlass',
      'Enamel',
      'Firebox',
      'FrontLights',
      'Glass',
      'Interior',
      'Instruments',
      'Satin',
    ],
    budgets: {
      full: { triangles: 300_000, drawCalls: 96 },
      middle: { triangles: 45_000, drawCalls: 40 },
      far: { triangles: 10_000, drawCalls: 16 },
    },
    bytes: { base: 1.8, detail: 5.75 },
  },
  // The tender rides on two three-axle trucks and carries the coal.
  northerntender: {
    ...bogie(
      ['Eye', 'FrontCoupler', 'RearCoupler', 'Load', 'RearLampT', 'RearLampL', 'RearLampR'],
      ['Alloy', 'Chassis', 'Coal', 'Enamel', 'RearLights', 'Satin'],
    ),
    pivots: [...SWISS_PIVOTS, 'FrontAxleC', 'RearAxleC'],
    axles: [
      { name: 'FrontAxleA', under: 'FrontBogie' },
      { name: 'FrontAxleB', under: 'FrontBogie' },
      { name: 'FrontAxleC', under: 'FrontBogie' },
      { name: 'RearAxleA', under: 'RearBogie' },
      { name: 'RearAxleB', under: 'RearBogie' },
      { name: 'RearAxleC', under: 'RearBogie' },
    ],
    budgets: {
      full: { triangles: 80_000, drawCalls: 32 },
      middle: { triangles: 14_000, drawCalls: 14 },
      far: { triangles: 3_000, drawCalls: 6 },
    },
    bytes: { base: 0.8, detail: 2.55 },
  },
  daycoach: {
    ...bogie(
      ['Eye', 'FrontCoupler', 'RearCoupler', 'PassengersA', 'PassengersB'],
      ['Alloy', 'CeilingLights', 'Chassis', 'Enamel', 'Glass', 'Instruments', 'Interior', 'Satin'],
    ),
    budgets: {
      full: { triangles: 90_000, drawCalls: 40 },
      middle: { triangles: 18_000, drawCalls: 16 },
      far: { triangles: 4_000, drawCalls: 6 },
    },
    bytes: { base: 0.95, detail: 2.75 },
  },
  observation: {
    ...bogie(
      [
        'Eye',
        'FrontCoupler',
        'RearCoupler',
        'PassengersA',
        'PassengersB',
        'RearLampT',
        'RearLampL',
        'RearLampR',
      ],
      [
        'Alloy',
        'CeilingLights',
        'Chassis',
        'Enamel',
        'Glass',
        'Instruments',
        'Interior',
        'RearLights',
        'Satin',
      ],
    ),
    budgets: {
      full: { triangles: 100_000, drawCalls: 44 },
      middle: { triangles: 18_000, drawCalls: 16 },
      far: { triangles: 4_000, drawCalls: 6 },
    },
    bytes: { base: 0.95, detail: 2.85 },
  },
  widecab: {
    ...bogie(
      [
        'Eye',
        'EyeTarget',
        'FrontCoupler',
        'RearCoupler',
        'FrontLampT',
        'FrontLampL',
        'FrontLampR',
        'RearLampT',
        'RearLampL',
        'RearLampR',
        'Speedometer',
        'Throttle',
        'AirGauge',
        'BrakeGauge',
        'Exhaust',
      ],
      [
        'Alloy',
        'CeilingLights',
        'Chassis',
        'DialGlass',
        'Enamel',
        'FrontLights',
        'Glass',
        'Instruments',
        'Interior',
        'RearLights',
        'Satin',
      ],
    ),
    pivots: [...SWISS_PIVOTS, 'FrontAxleC', 'RearAxleC'],
    axles: [
      { name: 'FrontAxleA', under: 'FrontBogie' },
      { name: 'FrontAxleB', under: 'FrontBogie' },
      { name: 'FrontAxleC', under: 'FrontBogie' },
      { name: 'RearAxleA', under: 'RearBogie' },
      { name: 'RearAxleB', under: 'RearBogie' },
      { name: 'RearAxleC', under: 'RearBogie' },
    ],
    budgets: {
      full: { triangles: 180_000, drawCalls: 64 },
      middle: { triangles: 36_000, drawCalls: 28 },
      far: { triangles: 8_000, drawCalls: 10 },
    },
    bytes: { base: 1.3, detail: 3.95 },
  },
  hopper: {
    ...bogie(['Eye', 'FrontCoupler', 'RearCoupler', 'Load'], ['Chassis', 'Coal', 'Enamel']),
    budgets: {
      full: { triangles: 30_000, drawCalls: 16 },
      middle: { triangles: 10_000, drawCalls: 8 },
      far: { triangles: 2_000, drawCalls: 4 },
    },
    bytes: { base: 0.45, detail: 0.85 },
  },
  // The empty hopper shares the loaded car's model and file, with the load hidden.
  emptyhopper: {
    ...bogie(['Eye', 'FrontCoupler', 'RearCoupler', 'Load'], ['Chassis', 'Coal', 'Enamel']),
    budgets: {
      full: { triangles: 30_000, drawCalls: 16 },
      middle: { triangles: 10_000, drawCalls: 8 },
      far: { triangles: 2_000, drawCalls: 4 },
    },
    bytes: { base: 0.45, detail: 0.85 },
  },
}

// The running-gear figures of section 2.1: the axle spacing and the wheel radius of
// each truck. The Swiss trucks keep a plausible metre-gauge spread of their own.
const GEAR = {
  pilot: { spacing: 1.8, radius: 0.457 },
  trailing: { spacing: 1.6, radius: 0.533 },
  tender: { spacing: 1.6, radius: 0.457 },
  coach: { spacing: 2.74, radius: 0.457 },
  diesel: { spacing: 2.07, radius: 0.508 },
  hopper: { spacing: 1.78, radius: 0.457 },
  swiss: { spacing: 2.0, radius: 0.45 },
} as const

const GEAR_OF: Partial<Record<Vehicle, keyof typeof GEAR>> = {
  northerntender: 'tender',
  daycoach: 'coach',
  observation: 'coach',
  widecab: 'diesel',
  hopper: 'hopper',
  emptyhopper: 'hopper',
}

function gearOf(kind: Vehicle) {
  const gear = GEAR_OF[kind]
  return gear ? GEAR[gear] : GEAR.swiss
}

// The body box of section 2.1: width and height in metres. The Swiss stock keeps a
// plausible box of its own until a build measures it.
const BODY: Partial<Record<Vehicle, [number, number]>> = {
  northern: [3.4, 4.88],
  northerntender: [3.3, 4.6],
  daycoach: [3.05, 4.1],
  observation: [3.05, 4.1],
  widecab: [3.14, 4.69],
  hopper: [3.2, 4.15],
  emptyhopper: [3.2, 3.85],
}
const SWISS_BODY: [number, number] = [3.0, 4.2]

// The drivers of the steam rig: four of them, one driving pitch apart, held in the
// frame. The main driver carries the crank and eccentric pins.
const DRIVERS = { pitch: 1.97, radius: 0.889, main: 'Driver2' } as const

// The finish of the mesh a cab fitting or load carries, from the material rule of
// 2.5. The running gear and the animated gear take theirs where they are built.
function finishOf(name: string): string | undefined {
  if (name === 'Load') return 'Coal'
  if (name === 'WaterGlass') return 'DialGlass'
  if (name === 'Speedometer' || name.endsWith('Gauge')) return 'Instruments'
  if (name === 'ToggleP' || name === 'ToggleL') return 'Alloy'
  if (name === 'Throttle' || name === 'Reverser' || name === 'BrakeValve') return 'Alloy'
  if (/^Pilot[A-Z0-9]+$/.test(name)) return 'PilotLights'
  return undefined
}

/** The rest x of a truck: the body pivots at the wheelbase, the extra trucks from STOCK. */
export function truckRestX(kind: Vehicle, index: number): number {
  const row = STOCK[kind]
  if (index === 0) return row.wheelbase / 2
  if (index === 1) return -row.wheelbase / 2
  return row.trucks?.[index - 2] ?? 0
}

/** Where a marker or cab fitting stands in the stand-in, in metres from the origin. */
function restPos(kind: Vehicle, name: string): [number, number, number] {
  const row = STOCK[kind]
  const half = row.length / 2
  const offset = row.offset ?? 0
  // The Swiss cabs face the nose; the American cabs sit at the back of the model.
  const swiss = kind === 'electric' || kind === 'diesel'
  const cab = swiss ? half - 0.9 : -half + 2.6
  switch (name) {
    case 'Eye':
      return [row.length / 4, 2.6, 0.6]
    case 'EyeTarget':
      return [row.length / 4 + 30, 1.6, 0.6]
    case 'FrontCoupler':
      return [half - offset, 0.876, 0]
    case 'RearCoupler':
      return [-half - offset, 0.876, 0]
    case 'FrontLampT':
      return [half - 0.4, 3.2, 0]
    case 'FrontLampL':
      return [half - 0.4, 1.7, -1]
    case 'FrontLampR':
      return [half - 0.4, 1.7, 1]
    case 'RearLampT':
      return [-half + 0.4, 3.2, 0]
    case 'RearLampL':
      return [-half + 0.4, 1.7, -1]
    case 'RearLampR':
      return [-half + 0.4, 1.7, 1]
    case 'Stack':
      return [half - 3.2, 4.85, 0]
    case 'CockR':
      return [half - 3.4, 0.4, 1.37]
    case 'CockL':
      return [half - 3.4, 0.4, -1.37]
    case 'Whistle':
      return [-row.length / 4, 4.85, 1]
    case 'FireboxGlow':
      return [-row.length / 4, 1.2, 0]
    case 'Speedometer':
      return swiss ? [cab, 2.29, 0.45] : [cab, 3.4, 1.3]
    case 'BoilerGauge':
      return [cab, 3.6, 0.9]
    case 'BrakeGauge':
      return swiss ? [cab, 2.29, 0.19] : [cab, 3.35, 0.63]
    case 'AirGauge':
      return swiss ? [cab, 2.29, 0.7] : [cab, 3.35, 0.92]
    case 'WaterGlass':
      return [cab, 3.3, 0.37]
    case 'Throttle':
      return swiss ? [cab, 2.31, 0.3] : [cab + 0.2, 3.17, 0.49]
    case 'Reverser':
      return [cab + 0.3, 2.78, 1.33]
    case 'BrakeValve':
      return [cab + 0.35, 2.85, 0.81]
    case 'Exhaust':
      return [-half + 5, 4.5, 0]
    case 'Load':
      return [-row.length / 4, 1.6, 0]
    case 'PassengersA':
      return [-row.length / 4, 0, 0]
    case 'PassengersB':
      return [row.length / 4, 0, 0]
    case 'ToggleL':
      return [cab, 2.31, 1.01]
    case 'ToggleP':
      return [cab, 2.31, 0.87]
    case 'Pilot0':
      return [cab, 2.35, -0.1]
    case 'PilotBAT':
      return [cab, 2.24, -0.2]
    case 'PilotLAMP':
      return [cab, 2.24, -0.1]
    case 'PilotP':
      return [cab, 2.24, 0.01]
    case 'PilotR':
      return [cab, 2.35, -0.2]
    case 'PilotV':
      return [cab, 2.35, 0.01]
    default:
      return [0, 0, 0]
  }
}

function mesh(
  name: string,
  geometry: BoxGeometry | CylinderGeometry,
  finish: string,
  x: number,
  y: number,
  z: number,
) {
  const item = new Mesh(
    geometry,
    new MeshStandardMaterial({ name: finish, roughness: 0.6, metalness: 0.1 }),
  )
  item.name = name
  item.position.set(x, y, z)
  return item
}

/** A named node of the stand-in; the tables name every node it carries. */
function at(nodes: Map<string, Object3D>, name: string) {
  const node = nodes.get(name)
  if (!node) throw new Error(`${name} is not in the rig`)
  return node
}

/**
 * The stand-in stock of section 2.8: a group of boxes and cylinders carrying the
 * real names, built from STOCK and the tables, for the T7-T9 unit tests to run
 * against. The running gear stands at its rest pose; the markers stand where the
 * rig reads them.
 */
export function standin(kind: Vehicle): Group {
  const rig = RIG[kind]
  const row = STOCK[kind]
  const gauge = GAUGES[row.gauge].gauge
  const root = new Group()
  root.name = kind
  const nodes = new Map<string, Object3D>()
  for (const name of rigNodes(rig)) {
    const node = new Object3D()
    node.name = name
    nodes.set(name, node)
  }
  // The nodes the rig rules below place themselves.
  const placed = new Set(['Body', ...rig.trucks, ...rig.axles.map((axle) => axle.name)])
  if (rig.rig === 'steam') {
    for (const side of ['R', 'L']) {
      for (const part of [
        'SideRod',
        'MainRod',
        'Crosshead',
        'ExpansionLink',
        'RadiusRod',
        'EccentricRod',
        'CombinationLever',
        'SwingLink',
        'BellCrank',
        'ValveStem',
        'UnionLink',
      ])
        placed.add(`${part}${side}`)
      for (const part of [
        'MainRod',
        'EccentricRod',
        'ExpansionLink',
        'RadiusRod',
        'CombinationLever',
        'SwingLink',
        'BellCrank',
        'UnionLink',
      ])
        placed.add(`${part}${side}End`)
      placed.add(`ExpansionLink${side}Die`)
      placed.add(`BellCrank${side}In`)
      placed.add(`CombinationLever${side}Pin`)
      placed.add(`Crank${side}`)
      placed.add(`Eccentric${side}`)
    }
    for (const name of ['ReverseYoke', 'ReachRod']) {
      placed.add(name)
      placed.add(`${name}End`)
    }
    placed.add('ReverseYokeHanger')
  }

  // The body box stands on the rails between the pivots.
  const [width, height] = BODY[kind] ?? SWISS_BODY
  const body = at(nodes, 'Body')
  body.add(
    mesh('Body_Enamel', new BoxGeometry(row.length, height, width), 'Enamel', 0, height / 2, 0),
  )
  root.add(body)

  // The trucks stand at their rest positions. The steam body pivots stay empty;
  // the pilot and trailing trucks carry their frames.
  for (const [index, name] of rig.trucks.entries()) {
    const truck = at(nodes, name)
    truck.position.set(truckRestX(kind, index), 0, 0)
    root.add(truck)
    if (rig.rig === 'steam' && index < 2) continue
    const gear = gearOf(kind)
    const axles = rig.axles.filter((axle) => axle.under === name)
    truck.add(
      mesh(
        `${name}_Chassis`,
        new BoxGeometry((axles.length - 1) * gear.spacing + 1.2, 0.8, 2.5),
        'Chassis',
        0,
        0.4,
        0,
      ),
    )
  }

  // The wheelsets tread the rails at the vehicle's own gauge, and the drivers roll
  // in the frame at the driving pitch.
  for (const { name, under } of rig.axles) {
    const axle = at(nodes, name)
    const driver = /^Driver/.test(name)
    const gear = driver
      ? { spacing: 0, radius: DRIVERS.radius }
      : under === 'PilotTruck'
        ? GEAR.pilot
        : under === 'TrailingTruck'
          ? GEAR.trailing
          : gearOf(kind)
    if (driver) {
      axle.position.set((1.5 - (Number(name.at(-1)) - 1)) * DRIVERS.pitch, DRIVERS.radius, 0)
      body.add(axle)
    } else {
      const letters = rig.axles.filter((axle) => axle.under === under)
      const index = letters.findIndex((axle) => axle.name === name)
      axle.position.set(((letters.length - 1) / 2 - index) * gear.spacing, gear.radius, 0)
      at(nodes, under).add(axle)
    }
    const wheel = new CylinderGeometry(gear.radius, gear.radius, gauge + 0.3, 16)
    wheel.rotateX(Math.PI / 2)
    axle.add(mesh(`${name}_Chassis`, wheel, 'Chassis', 0, 0, 0))
  }

  // The steam rig's rods, crossheads and valve gear stand at plausible rest poses
  // off the body; T7 solves them each frame against the built rig. The crank and
  // eccentric pins ride the main driver, the right one a quarter turn ahead.
  if (rig.rig === 'steam') {
    const first = at(nodes, 'Driver1')
    const last = at(nodes, 'Driver4')
    const main = at(nodes, DRIVERS.main)
    const rod = (name: string, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const pivot = at(nodes, name)
      pivot.position.set(x, y, z)
      pivot.add(mesh(`${name}_Alloy`, new BoxGeometry(w, h, d), 'Alloy', 0, 0, 0))
      body.add(pivot)
    }
    /** A marker in the frame of the part it rides on. */
    const joint = (part: string, name: string, x: number, y: number) => {
      at(nodes, name).position.set(x, y, 0)
      at(nodes, part).add(at(nodes, name))
    }
    // The two yokes and reach rods turn together, each pair as one centre-line part.
    for (const [name, x, y] of [
      ['ReverseYoke', 2.6, 1.3],
      ['ReachRod', 2.6, 2],
    ] as const) {
      const pivot = at(nodes, name)
      pivot.position.set(x, y, 0)
      pivot.add(mesh(`${name}_Chassis`, new BoxGeometry(0.1, 0.1, 2.8), 'Chassis', 0, 0, 0))
      body.add(pivot)
    }
    joint('ReverseYoke', 'ReverseYokeHanger', 0, 0.4)
    joint('ReverseYoke', 'ReverseYokeEnd', 0, 0.7)
    joint('ReachRod', 'ReachRodEnd', -6, 0)
    for (const side of ['R', 'L'] as const) {
      const z = side === 'R' ? 1.1 : -1.1
      const zz = side === 'R' ? 1.33 : -1.33
      rod(
        `SideRod${side}`,
        (first.position.x + last.position.x) / 2,
        DRIVERS.radius,
        z,
        first.position.x - last.position.x + 0.8,
        0.12,
        0.12,
      )
      rod(`MainRod${side}`, 2.6, 1.0, z, 3.5, 0.1, 0.1)
      rod(`Crosshead${side}`, first.position.x + 1.9, DRIVERS.radius, z, 0.5, 0.3, 0.3)
      rod(`ExpansionLink${side}`, 2.6, 1.6, zz, 0.6, 0.1, 0.1)
      rod(`RadiusRod${side}`, 2.6, 1.6, zz, 2.5, 0.1, 0.1)
      rod(`EccentricRod${side}`, 1.4, 1.07, zz, 1.6, 0.1, 0.1)
      rod(`CombinationLever${side}`, 5.1, 1.7, zz, 0.1, 1.0, 0.1)
      rod(`SwingLink${side}`, 2.6, 1.7, zz, 0.1, 0.4, 0.1)
      rod(`BellCrank${side}`, 3, 1.9, zz, 0.4, 0.4, 0.1)
      rod(`ValveStem${side}`, 5.1, 1.6, zz, 0.5, 0.1, 0.1)
      rod(`UnionLink${side}`, first.position.x + 1.9, DRIVERS.radius, zz, 0.6, 0.1, 0.1)
      joint(`BellCrank${side}`, `BellCrank${side}In`, -0.4, -0.2)
      joint(`BellCrank${side}`, `BellCrank${side}End`, 0, -0.5)
      joint(`SwingLink${side}`, `SwingLink${side}End`, 0, -0.4)
      joint(`UnionLink${side}`, `UnionLink${side}End`, 0.6, -0.1)
      joint(`CombinationLever${side}`, `CombinationLever${side}Pin`, 0, -0.16)
      for (const part of [
        'MainRod',
        'EccentricRod',
        'ExpansionLink',
        'RadiusRod',
        'CombinationLever',
      ]) {
        const end = at(nodes, `${part}${side}End`)
        end.position.set(0.3, -0.2, 0)
        at(nodes, `${part}${side}`).add(end)
      }
      at(nodes, `ExpansionLink${side}Die`).position.set(0.2, -0.13, 0)
      at(nodes, `ExpansionLink${side}`).add(at(nodes, `ExpansionLink${side}Die`))
      const crank = at(nodes, `Crank${side}`)
      crank.position.set(0.4, 0, z)
      main.add(crank)
      const eccentric = at(nodes, `Eccentric${side}`)
      eccentric.position.set(0, 0.18, zz)
      main.add(eccentric)
    }
  }

  // The markers and cab fittings stand where the rig reads them.
  for (const name of rigNodes(rig)) {
    if (placed.has(name)) continue
    const node = at(nodes, name)
    const [x, y, z] = restPos(kind, name)
    node.position.set(x, y, z)
    const finish = finishOf(name)
    if (finish) node.add(mesh(`${name}_${finish}`, new BoxGeometry(0.3, 0.3, 0.1), finish, 0, 0, 0))
    body.add(node)
  }
  if (row.load === false) at(nodes, 'Load').visible = false
  return root
}
