import { trainName } from '../editor/trains.ts'
import { LIMITS } from '../library/layout.ts'
import { offered } from '../preview.ts'
import { GAUGES, type Gauge, STOCK, type Train, type Vehicle } from '../rail/types.ts'

/** Plain consist data, free of the DOM, so it can be checked in Node. */
export type Draft = Pick<Train, 'name' | 'vehicles' | 'color'>

type Entry = {
  /** Short noun for buttons and lists. */
  noun: string
  /** Running number painted on the model. */
  number: string
  livery: string
}

export const ROSTER: Record<Vehicle, Entry> = {
  electric: { noun: 'Electric', number: 'No. 614', livery: '#b72724' },
  diesel: { noun: 'Diesel', number: 'No. 241', livery: '#19466a' },
  coach: { noun: 'Coach', number: 'B 214', livery: '#b72724' },
  boxcar: { noun: 'Covered wagon', number: 'G 412', livery: '#7b3b26' },
  flatbed: { noun: 'Timber flatbed', number: 'R 126', livery: '#3d4a43' },
  northern: {
    noun: 'Northern',
    number: 'No. 917',
    livery: '#6f2a20',
  },
  northerntender: {
    noun: 'Tender',
    number: 'No. 917',
    livery: '#6f2a20',
  },
  daycoach: {
    noun: 'Day coach',
    number: 'No. 1501',
    livery: '#6f2a20',
  },
  observation: {
    noun: 'Observation car',
    number: 'No. 1590',
    livery: '#6f2a20',
  },
  widecab: {
    noun: 'Wide-cab diesel',
    number: 'No. 515',
    livery: '#1d1e20',
  },
  hopper: {
    noun: 'Coal hopper',
    number: 'RHRR 3001',
    livery: '#1d1e20',
  },
  emptyhopper: {
    noun: 'Empty hopper',
    number: 'RHRR 3002',
    livery: '#1d1e20',
  },
}

/**
 * Every kind in STOCK that this build offers, in roster order. Production builds leave out the
 * kinds that are not ready. Unknown future kinds fall back to a plain car.
 */
export const KINDS = offered(Object.keys(STOCK) as Vehicle[], (kind) => STOCK[kind].ready)
export const LOCOMOTIVES = KINDS.filter((kind) => STOCK[kind].role === 'locomotive')
const TENDER: Vehicle = STOCK.northern.tender ?? 'northerntender'

/** Keep the Northern's drawbar tender immediately behind its engine. */
function paired(vehicles: readonly Vehicle[]): Vehicle[] {
  const result: Vehicle[] = []
  for (let i = 0; i < vehicles.length; i++) {
    const kind = vehicles[i]
    if (kind === TENDER) continue
    result.push(kind)
    if (kind === 'northern' && vehicles[i + 1] !== TENDER) result.push(TENDER)
    else if (kind === 'northern' && vehicles[i + 1] === TENDER) {
      result.push(TENDER)
      i++
    }
  }
  return result
}

export const LIVERIES = [
  { name: 'Signal red', color: '#b72724' },
  { name: 'Lake blue', color: '#19466a' },
  { name: 'Pine green', color: '#2c5a43' },
  { name: 'Chestnut', color: '#6b3324' },
  { name: 'Ochre', color: '#c08a2c' },
  { name: 'Slate', color: '#3b4447' },
  { name: 'Tuscan red', color: '#6f2a20' },
  { name: 'Coal black', color: '#1d1e20' },
] as const

export function entry(kind: Vehicle): Entry {
  return (
    ROSTER[kind] ?? {
      noun: kind.charAt(0).toUpperCase() + kind.slice(1),
      number: '',
      livery: '#b72724',
    }
  )
}

export function label(kind: Vehicle) {
  const { noun, number } = entry(kind)
  return number ? `${noun} ${number}` : noun
}

/** A new train when the workshop adds one. */
export function blankDraft(): Draft {
  return { name: 'Valley local', vehicles: ['electric', 'coach', 'coach'], color: '#b72724' }
}

export function copyDraft(train: Draft): Draft {
  return { name: train.name, vehicles: [...train.vehicles], color: train.color }
}

/** True when confirming would leave the train exactly as it was. */
export function sameDraft(a: Draft, b: Draft) {
  return (
    a.name.trim() === b.name.trim() &&
    a.color.toLowerCase() === b.color.toLowerCase() &&
    a.vehicles.length === b.vehicles.length &&
    a.vehicles.every((kind, i) => kind === b.vehicles[i])
  )
}

/**
 * The name a placed train will carry. It uses the editor's own rule, so the
 * tray never promises a name that placing the train would not give.
 */
export function placedName(name: string, trains: readonly Pick<Train, 'name'>[]) {
  return trainName(
    name,
    trains.map((t) => t.name),
  )
}

/** Length over couplers in metres. */
export function consistLength(vehicles: readonly Vehicle[]) {
  return vehicles.reduce((sum, kind) => sum + STOCK[kind].length, 0)
}

/** The slowest vehicle limits the train, in km/h. */
export function topSpeed(vehicles: readonly Vehicle[]) {
  if (!vehicles.length) return 0
  return Math.round(Math.min(...vehicles.map((kind) => STOCK[kind].maxSpeed)) * 3.6)
}

export function hasTightCurveOverhang(vehicles: readonly Vehicle[], gauge: Gauge = 'metre') {
  const radius = GAUGES[gauge].tightCurve
  return vehicles.some((kind) => STOCK[kind].curve !== undefined && STOCK[kind].curve > radius)
}

export function summary(vehicles: readonly Vehicle[]) {
  const n = vehicles.length
  return `${n} ${n === 1 ? 'vehicle' : 'vehicles'} · ${Number(consistLength(vehicles).toFixed(1))} m · up to ${topSpeed(vehicles)} km/h`
}

/** A copy with one vehicle moved by delta places, kept within the cars behind the locomotive. */
export function move(vehicles: readonly Vehicle[], index: number, delta: number): Vehicle[] {
  const next = [...vehicles]
  const target = index + delta
  if (index < 1 || target < 1 || index >= next.length || target >= next.length) return next
  const first = next[index] === TENDER && next[index - 1] === 'northern' ? index - 1 : index
  const group =
    next[first] === 'northern' && next[first + 1] === TENDER
      ? next.splice(first, 2)
      : next.splice(first, 1)
  const adjusted = target > first ? target - group.length + 1 : target
  next.splice(Math.max(1, adjusted), 0, ...group)
  return paired(next)
}

/** Change the leading locomotive, keeping the cars. */
export function lead(vehicles: readonly Vehicle[], kind: Vehicle): Vehicle[] {
  const cars = [...vehicles.slice(1)]
  if (vehicles[0] === 'northern' && cars[0] === TENDER) cars.shift()
  return paired([kind, ...cars])
}

export function append(vehicles: readonly Vehicle[], kind: Vehicle): Vehicle[] {
  const additions =
    kind === 'northern' ? (['northern', TENDER] as Vehicle[]) : kind === TENDER ? [] : [kind]
  return vehicles.length + additions.length > LIMITS.vehicles
    ? [...vehicles]
    : [...vehicles, ...additions]
}

export function removeAt(vehicles: readonly Vehicle[], index: number): Vehicle[] {
  if (index < 1) return [...vehicles]
  const first = vehicles[index] === TENDER && vehicles[index - 1] === 'northern' ? index - 1 : index
  const last = vehicles[first] === 'northern' && vehicles[first + 1] === TENDER ? first + 1 : first
  return vehicles.filter((_, i) => i < first || i > last)
}

// biome-ignore lint/suspicious/noControlCharactersInRegex: names may not contain control characters
const CONTROL = /[\u0000-\u001f\u007f]/
export const COLOR = /^#[0-9a-f]{6}$/i

/** A sentence for people, or undefined when the library will accept the train. */
export function problem(draft: Draft): string | undefined {
  const name = draft.name.trim()
  if (!name) return 'Give the train a name.'
  if (name.length > LIMITS.name) return `Keep the name to ${LIMITS.name} characters.`
  if (CONTROL.test(name)) return 'The name contains a character that cannot be saved.'
  if (!draft.vehicles.length || STOCK[draft.vehicles[0]]?.role !== 'locomotive')
    return 'A train starts with a locomotive.'
  if (draft.vehicles.some((kind) => !Object.hasOwn(STOCK, kind)))
    return 'The train includes a vehicle that is not in the roster.'
  if (draft.vehicles.length > LIMITS.vehicles)
    return `A train can have at most ${LIMITS.vehicles} vehicles.`
  if (!COLOR.test(draft.color)) return 'Choose a colour.'
  return undefined
}

/** Trim the name and normalise the colour for the layout. */
export function finish(draft: Draft): Draft {
  return {
    name: draft.name.trim(),
    vehicles: [...draft.vehicles],
    color: draft.color.toLowerCase(),
  }
}

function shade(hex: string, amount: number) {
  const n = Number.parseInt(hex.slice(1), 16)
  const mix = (c: number) =>
    Math.round(amount < 0 ? c * (1 + amount) : c + (255 - c) * amount)
      .toString(16)
      .padStart(2, '0')
  return `#${mix(n >> 16)}${mix((n >> 8) & 255)}${mix(n & 255)}`
}

const BOGIE = '#1d2422'
const ROOF = '#5d6461'
const GLASS = '#d9e6dc'

function bogies(kind: Vehicle) {
  const { length, wheelbase } = STOCK[kind]
  return [length / 2 - wheelbase / 2, length / 2 + wheelbase / 2]
    .map(
      (x) =>
        `<rect x="${x - 1.3}" y="3.95" width="2.6" height=".45" rx=".1" fill="${BOGIE}"/><circle cx="${x - 0.68}" cy="4.42" r=".43" fill="${BOGIE}"/><circle cx="${x + 0.68}" cy="4.42" r=".43" fill="${BOGIE}"/>`,
    )
    .join('')
}

/**
 * A side elevation of one vehicle in metres, nose to the left, from roof at
 * about y 0 to the rail head at y 4.85. Original drawings, not the GLB shapes.
 */
export function profile(kind: Vehicle, color: string): string {
  const L = STOCK[kind]?.length ?? 10
  const dark = shade(color, -0.35)
  const light = shade(color, 0.22)
  const frame = `<rect x=".35" y="3.55" width="${L - 0.7}" height=".45" fill="${BOGIE}"/>`
  const buffers = `<rect x="0" y="3.6" width=".4" height=".3" fill="${BOGIE}"/><rect x="${L - 0.4}" y="3.6" width=".4" height=".3" fill="${BOGIE}"/>`
  let body = ''
  switch (kind) {
    case 'electric': {
      const windows = [2.6, 4.4, 6.2, 8]
        .map((x) => `<rect x="${x}" y="1.45" width="1.25" height=".75" rx=".12" fill="${GLASS}"/>`)
        .join('')
      body = `<path d="M.2 3.6V1.9Q.2 1 1.1 .95H${L - 1.1}Q${L - 0.2} 1 ${L - 0.2} 1.9V3.6Z" fill="${color}"/>
<path d="M1.2 .95 3 .05h${L - 6}l1.8.9Z" fill="${ROOF}"/>
<path d="M4.2 .05 5.2-1.05h1.6L7.8.05M5.2-1.05h1.6" fill="none" stroke="${BOGIE}" stroke-width=".12"/>
<rect x=".55" y="1.35" width="1.2" height=".9" rx=".15" fill="${GLASS}"/><rect x="${L - 1.75}" y="1.35" width="1.2" height=".9" rx=".15" fill="${GLASS}"/>
${windows}<rect x=".2" y="2.75" width="${L - 0.4}" height=".16" fill="${light}"/><rect x=".2" y="3.25" width="${L - 0.4}" height=".35" fill="${dark}"/>`
      break
    }
    case 'diesel':
      body = `<path d="M.4 3.6V1.9H2.2V.55Q2.2.25 2.5.25H4.6Q4.9.25 4.9.55V1.4H${L - 0.6}Q${L - 0.3} 1.4 ${L - 0.3} 1.7V3.6Z" fill="${color}"/>
<rect x="2.55" y=".65" width=".9" height=".75" rx=".1" fill="${GLASS}"/><rect x="3.65" y=".65" width=".9" height=".75" rx=".1" fill="${GLASS}"/>
<rect x="5.6" y="1.75" width="${L - 6.6}" height="1.1" rx=".1" fill="${dark}" opacity=".55"/>
<rect x="6.2" y="1.05" width="1.3" height=".35" fill="${ROOF}"/><rect x="${L - 2.4}" y="1.05" width="1.3" height=".35" fill="${ROOF}"/>
<rect x=".4" y="3.05" width="${L - 0.7}" height=".2" fill="#e8c766"/>`
      break
    case 'coach': {
      const windows = Array.from(
        { length: 8 },
        (_, i) =>
          `<rect x="${1.7 + i * 1.5}" y="1.35" width="1.05" height=".8" rx=".1" fill="${GLASS}"/>`,
      ).join('')
      body = `<path d="M.3 3.6V1.1Q.3.75.65.75H${L - 0.65}Q${L - 0.3}.75 ${L - 0.3} 1.1V3.6Z" fill="${color}"/>
<path d="M.5.75Q1 .1 2 .1H${L - 2}Q${L - 1} .1 ${L - 0.5} .75Z" fill="${ROOF}"/>
<rect x=".55" y="1.2" width=".75" height="2.1" rx=".08" fill="${dark}"/><rect x="${L - 1.3}" y="1.2" width=".75" height="2.1" rx=".08" fill="${dark}"/>
${windows}<rect x=".3" y="2.5" width="${L - 0.6}" height=".14" fill="${light}"/>`
      break
    }
    case 'boxcar': {
      const planks = Array.from(
        { length: 7 },
        (_, i) =>
          `<path d="M.45 ${1.35 + i * 0.33}H${L - 0.45}" stroke="#4a2b1d" stroke-width=".05"/>`,
      ).join('')
      body = `<rect x=".35" y="1" width="${L - 0.7}" height="2.6" fill="#8a5436"/>${planks}
<path d="M.25 1Q.6.45 1.5.4H${L - 1.5}Q${L - 0.6}.45 ${L - 0.25} 1Z" fill="${ROOF}"/>
<rect x="${L / 2 - 1.1}" y="1.15" width="2.2" height="2.3" fill="#6e4129" stroke="${BOGIE}" stroke-width=".07"/>
<path d="M${L / 2 - 1.1} 2.3h2.2M${L / 2 - 1.1} 1.15l2.2 2.3" stroke="${BOGIE}" stroke-width=".07"/>
<rect x="1.1" y="1.5" width="1.4" height=".65" rx=".08" fill="${color}"/>`
      break
    }
    case 'northern':
      body = `<path d="M.25 3.6V1.25L1.2.6H${L - 3.8}L${L - 2.5}1.4V3.6Z" fill="${color}"/><rect x="1.3" y="1.35" width="1.1" height=".65" fill="${GLASS}"/><rect x="${L - 3.1}" y=".2" width=".38" height=".8" fill="${BOGIE}"/><path d="M.3 3.05H${L - 2.4}" stroke="#c6a45b" stroke-width=".12"/>`
      break
    case 'northerntender':
      body = `<path d="M.3 3.6V1.1H${L - 0.3}V3.6Z" fill="${color}"/><path d="M.3 1.1H${L - 0.3}" stroke="#c6a45b" stroke-width=".16"/><path d="M1.2 1.2Q${L / 2} .2 ${L - 1.2} 1.2Z" fill="${BOGIE}"/>`
      break
    case 'daycoach':
    case 'observation': {
      const windows = Array.from(
        { length: 9 },
        (_, i) =>
          `<rect x="${1 + (i * (L - 2)) / 9}" y="1.35" width="${(L - 2) / 14}" height=".75" fill="${GLASS}"/>`,
      ).join('')
      body = `<path d="M.25 3.6V1Q.25.6.8.6H${L - 0.8}Q${L - 0.25}.6 ${L - 0.25}1V3.6Z" fill="${color}"/><path d="M.3 1.05H${L - 0.3}" stroke="#c6a45b" stroke-width=".12"/>${windows}<path d="M.3 2.45H${L - 0.3}" stroke="#c6a45b" stroke-width=".1"/>`
      break
    }
    case 'widecab':
      body = `<path d="M.3 3.6V1.4L1 .75H4.4L5.2 1.4H${L - 0.5}V3.6Z" fill="${color}"/><rect x="1.5" y=".9" width="1.2" height=".7" fill="${GLASS}"/><rect x="3" y=".9" width="1.1" height=".7" fill="${GLASS}"/><path d="M.3 2.9H${L - 0.3}" stroke="#eee" stroke-width=".12"/>`
      break
    case 'hopper':
    case 'emptyhopper': {
      const load =
        kind === 'hopper' ? `<path d="1.4 1.2Q${L / 2} .15 ${L - 1.4} 1.2Z" fill="#393b38"/>` : ''
      body = `<path d="M.4 1H${L - 0.4}L${L - 1.2}3.25H1.2Z" fill="${color}" stroke="${dark}" stroke-width=".12"/>${load}<path d="M.7 1.2H${L - 0.7}M1 2H${L - 1}M1.3 2.8H${L - 1.3}" stroke="${light}" stroke-width=".1"/>`
      break
    }
    case 'flatbed': {
      const logs = [2.55, 2.0, 1.45]
        .map(
          (y, row) =>
            `<rect x="${0.9 + row * 0.15}" y="${y}" width="${L - 1.8 - row * 0.3}" height=".55" rx=".27" fill="${row % 2 ? '#a1724b' : '#8c5f3c'}"/>`,
        )
        .join('')
      const stakes = [1.1, L / 2 - 1.5, L / 2 + 1.5, L - 1.1]
        .map((x) => `<rect x="${x - 0.09}" y="1.25" width=".18" height="2" fill="${color}"/>`)
        .join('')
      body = `<rect x=".3" y="3.1" width="${L - 0.6}" height=".5" fill="${dark}"/>${logs}${stakes}`
      break
    }
    default:
      body = `<rect x=".3" y="1" width="${L - 0.6}" height="2.6" rx=".3" fill="${color}"/>`
  }
  return `${body}${frame}${buffers}${bogies(kind)}`
}

/** A whole consist as an SVG string, locomotive on the left, scaled to height. */
export function consistSvg(vehicles: readonly Vehicle[], color: string, height = 44): string {
  let x = 0.4
  const parts: string[] = []
  for (const kind of vehicles) {
    parts.push(`<g transform="translate(${x.toFixed(2)} 1.3)">${profile(kind, color)}</g>`)
    x += (STOCK[kind]?.length ?? 10) + 0.35
  }
  const width = Math.max(x + 0.4, 12)
  return `<svg class="consist-art" viewBox="0 0 ${width.toFixed(2)} 6.6" height="${height}" width="${((height * width) / 6.6).toFixed(1)}" aria-hidden="true" focusable="false"><path d="M0 6.2H${width.toFixed(2)}" stroke="#9aa69e" stroke-width=".12"/>${parts.join('')}</svg>`
}

/** One vehicle drawn alone, for lists and buttons. */
export function vehicleSvg(kind: Vehicle, color: string, height = 28): string {
  return consistSvg([kind], color, height)
}
