import { trainName } from '../editor/trains.ts'
import { LIMITS } from '../library/layout.ts'
import { offered } from '../preview.ts'
import { GAUGES, type Gauge, STOCK, type Train, type Vehicle } from '../rail/types.ts'
import { metres } from '../world/units.ts'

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
  return `${n} ${n === 1 ? 'vehicle' : 'vehicles'} · ${metres(consistLength(vehicles))} · up to ${topSpeed(vehicles)} km/h`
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
/** Black stock, and the edge that lifts it off the dark panel behind it. */
const COAL = '#1d1e20'
const EDGE = '#566460'
const GOLD = '#c6a45b'
const STEEL = '#8d9893'

const wheels = (at: readonly number[], r: number) =>
  at
    .map(
      (x) =>
        `<circle cx="${x}" cy="${4.85 - r}" r="${r}" fill="${BOGIE}" stroke="${EDGE}" stroke-width=".07"/>`,
    )
    .join('')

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
    case 'northern': {
      // Black streamlining over the boiler, the livery on the skirt, and the cab at the back.
      const spokes = [6.9, 8.87, 10.84, 12.81]
      const drivers = spokes
        .map(
          (x) =>
            `<circle cx="${x}" cy="3.96" r=".84" fill="${BOGIE}" stroke="${STEEL}" stroke-width=".13"/><circle cx="${x}" cy="3.96" r=".2" fill="${STEEL}"/>`,
        )
        .join('')
      return `<path d="M1.5 4.15H18.6V3.5H1.5Z" fill="${BOGIE}"/>${wheels([2.3, 4.2, 14.7, 16.4], 0.5)}
<path d="M.3 3.9Q.2 1.1 2.6 .75H14.6V.5H18.3V3.3H5.6Q4.4 3.3 3.9 3.9Z" fill="${COAL}" stroke="${EDGE}" stroke-width=".07"/>
<path d="M.32 3.55Q3.4 3.5 4.3 2.1H18.3V2.85H5.2Q4 3.9 3.9 3.9H.3Z" fill="${color}"/>
<path d="M.32 3.55Q3.4 3.5 4.3 2.1H18.3M18.3 2.85H5.2Q4.4 3.3 3.9 3.9" fill="none" stroke="${GOLD}" stroke-width=".1"/>
<path d="M4.2 .75V.45H5.6V.75M9.4 .75Q9.5 .45 10 .45H11Q11.5 .45 11.6 .75" fill="${COAL}" stroke="${EDGE}" stroke-width=".07"/>
<circle cx=".95" cy="1.75" r=".26" fill="#ffe9b0"/><rect x="15.7" y=".95" width=".95" height=".85" rx=".08" fill="${GLASS}"/><rect x="16.85" y=".95" width=".95" height=".85" rx=".08" fill="${GLASS}"/>
${drivers}<rect x="3.3" y="3.55" width="1.7" height=".8" rx=".15" fill="${STEEL}"/><path d="M5 3.96H8.87M6.9 4.3H12.81" stroke="#d5dad4" stroke-width=".15"/><rect x="18.5" y="3.6" width=".7" height=".3" fill="${BOGIE}"/>`
    }
    case 'northerntender':
      return `<path d="M.8 1Q3 .1 5.6 .55T8.6 1Z" fill="#0f1112"/><path d="M.3 3.6V.85H8.8L9.6 1.2H13.4Q13.8 1.2 13.8 1.6V3.6Z" fill="${COAL}" stroke="${EDGE}" stroke-width=".07"/>
<rect x=".3" y="2.1" width="13.5" height=".75" fill="${color}"/><path d="M.3 2.1H13.8M.3 2.85H13.8" stroke="${GOLD}" stroke-width=".1"/>
<rect x="0" y="3.55" width="${L}" height=".4" fill="${BOGIE}"/>${wheels([1.5, 2.9, 4.3, 9.8, 11.2, 12.6], 0.46)}`
    case 'daycoach':
    case 'observation': {
      const tail = kind === 'observation'
      // The observation car ends in a rounded glass lounge.
      const end = tail ? `Q${L - 0.3} .95 ${L - 0.3} 2.4V3.6Z` : `Q${L - 0.3} .55 ${L - 0.3} 1V3.6Z`
      const crown = tail ? L - 3 : L - 0.8
      const count = tail ? 11 : 12
      const windows = Array.from(
        { length: count },
        (_, i) =>
          `<rect x="${(2.6 + i * 1.75).toFixed(2)}" y="1.35" width="1.25" height=".8" rx=".12" fill="${GLASS}"/>`,
      ).join('')
      const lounge = tail
        ? `<path d="M22.1 1.35H24.2Q25.05 1.55 25.2 2.15H22.1Z" fill="${GLASS}"/>`
        : `<rect x="${L - 1.5}" y="1.2" width=".8" height="2.2" rx=".08" fill="${dark}"/>`
      body = `<path d="M.3 3.6V1Q.3 .55 .8 .55H${crown}${end}" fill="${color}"/><path d="M.3 1Q.4 .2 1.3 .2H${crown}Q${crown + (tail ? 1.7 : 0.4)} .25 ${tail ? L - 0.9 : L - 0.3} 1Z" fill="${COAL}" stroke="${EDGE}" stroke-width=".07"/>
<rect x=".7" y="1.2" width=".8" height="2.2" rx=".08" fill="${dark}"/>${windows}${lounge}<path d="M.3 2.45H${L - 0.3}M.3 3.2H${L - 0.3}" stroke="${GOLD}" stroke-width=".1"/>`
      break
    }
    case 'widecab': {
      const doors = Array.from(
        { length: 8 },
        (_, i) =>
          `<path d="M${(6.6 + i * 1.25).toFixed(2)} 1.45V2.75" stroke="${EDGE}" stroke-width=".08"/>`,
      ).join('')
      return `<path d="M.4 3.55V1.75L1.7 1.45L2.3 .55H5.4V1.1H17.4V.6H21.4L21.9 1V3.55Z" fill="${color}" stroke="${EDGE}" stroke-width=".08"/>
<path d="M2 1.4L2.5 .8H3.3V1.4Z" fill="${GLASS}"/><rect x="3.7" y=".8" width="1.2" height=".7" rx=".08" fill="${GLASS}"/>${doors}
<rect x="7.4" y=".7" width="1.1" height=".4" fill="${EDGE}"/><rect x="11" y=".75" width="2.4" height=".35" fill="${EDGE}"/><path d="M18 1H21M18 1.3H21M18 1.6H21" stroke="${EDGE}" stroke-width=".12"/>
<rect x=".35" y="3.1" width="${L - 0.7}" height=".18" fill="#e9ebe4"/><rect x="8.6" y="3.55" width="5" height=".85" rx=".2" fill="${BOGIE}"/>
<rect x="0" y="3.5" width="${L}" height=".4" fill="${BOGIE}"/>${wheels([1.2, 2.85, 4.5, 17.8, 19.45, 21.1], 0.5)}`
    }
    case 'hopper':
    case 'emptyhopper': {
      const load =
        kind === 'hopper'
          ? `<path d="M.8 1.05Q2.6 .2 4.6 .5T8.4 .35T12.2 .45T${L - 0.8} 1.05Z" fill="#101213" stroke="${EDGE}" stroke-width=".06"/>`
          : ''
      const posts = Array.from({ length: 9 }, (_, i) => {
        const x = (1.75 + i * 1.5).toFixed(2)
        return `<path d="M${x} 1.05V3.1" stroke="${EDGE}" stroke-width=".13"/>`
      }).join('')
      body = `${load}<path d="M.4 1.05H${L - 0.4}V2.2L${L - 2.2} 3.1H11.2L10.4 3.9H9.2L8.6 3.1H6.9L6.3 3.9H5.1L4.3 3.1H2.2L.4 2.2Z" fill="${color}" stroke="${EDGE}" stroke-width=".08"/>${posts}<path d="M.3 1.05H${L - 0.3}" stroke="${light}" stroke-width=".16"/><path d="M.55 2.2V3.6M${L - 0.55} 2.2V3.6" stroke="${EDGE}" stroke-width=".12"/>`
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
