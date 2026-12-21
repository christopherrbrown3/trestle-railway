import { LIMITS } from '../library/layout.ts'
import { type Shelf, type ShelfEntry, ShelfError } from '../library/shelf.ts'
import { offered, preview } from '../preview.ts'
import { GAUGES, type Gauge } from '../rail/types.ts'
import type { Kind, Layout } from '../world/types.ts'
import { objects } from '../world/types.ts'

/** Plain collection logic, free of the DOM, so it can be checked in Node. */

/** Photograph previews live beside, never inside, the shelf's own keys. */
export const PREVIEW = 'trestle.preview.'

// biome-ignore lint/suspicious/noControlCharactersInRegex: names may not contain control characters
const CONTROL = /[\u0000-\u001f\u007f]/

/** A sentence for people, or undefined when the name can be saved. */
export function nameProblem(name: string): string | undefined {
  const value = name.trim()
  if (!value) return 'Give the layout a name.'
  if (value.length > LIMITS.name) return `Keep the name to ${LIMITS.name} characters.`
  if (CONTROL.test(value)) return 'The name contains a character that cannot be saved.'
  return undefined
}

/** Names match as people read them, ignoring case and surrounding space. */
export function sameName(a: string, b: string) {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

/**
 * Where Save writes a layout: over the open layout's own record when it has one, otherwise a new
 * record. A different saved layout already using the name comes back as `clash`, so the player
 * can be asked before it is replaced.
 */
export function saveTarget(
  entries: readonly ShelfEntry[],
  name: string,
  current?: string,
): { id?: string; clash?: ShelfEntry } {
  const clash = entries.find((entry) => entry.id !== current && sameName(entry.name, name))
  return { id: current, clash }
}

/** A name for a copy that does not repeat an existing one. */
export function copyName(name: string, taken: readonly string[]) {
  const title = name.trim()
  const match = / copy(?: (\d+))?$/.exec(title)
  const base = title.slice(0, match?.index).trimEnd()
  const names = new Set(taken)
  // The stem can get shorter at each extra digit. Continue a saved copy's
  // number even when an earlier copy had a longer stem. A hand-typed number
  // must leave enough safe integers to step past every name on the shelf.
  const previous = Number(match?.[1] ?? 0)
  const start = names.has(title) && Number.isSafeInteger(previous + names.size + 1) ? previous + 1 : 1
  for (let n = start; ; n++) {
    const suffix = n > 1 ? ` copy ${n}` : ' copy'
    // Reserve the whole suffix before shortening the stem. Truncating the
    // finished name could eat the suffix and hand back a taken name for
    // every n, which loops forever on a title at the limit.
    const room = Math.max(0, LIMITS.name - suffix.length)
    let stem = base
    if (stem.length > room) {
      stem = base.slice(0, room)
      // Never leave half of an emoji pair at the cut.
      const last = stem.charCodeAt(stem.length - 1)
      if (last >= 0xd800 && last <= 0xdbff) stem = stem.slice(0, -1)
      stem = stem.trimEnd()
    }
    const candidate = `${stem}${suffix}`
    if (!names.has(candidate)) return candidate
  }
}

/** A file name a desktop or phone will accept. */
export function fileName(name: string) {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: control characters are not allowed in file names
  const unsafe = /[\\/:*?"<>|\u0000-\u001f\u007f]+/g
  const stem =
    name
      .trim()
      .replaceAll(unsafe, '-')
      .replaceAll(/\s+/g, ' ')
      .replace(/^\.+/, '')
      .slice(0, 80)
      .trim() || 'Trestle layout'
  return `${stem}.json`
}

/** Short, local, human dates. */
export function when(updated: number, now = Date.now(), locale?: string) {
  if (!updated) return 'Date unknown'
  const age = now - updated
  if (age >= 0 && age < 60_000) return 'Saved just now'
  if (age >= 0 && age < 3_600_000) {
    const minutes = Math.floor(age / 60_000)
    return `Saved ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} ago`
  }
  const date = new Date(updated)
  const today = new Date(now)
  const time = date.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
  if (date.toDateString() === today.toDateString()) return `Saved today, ${time}`
  const sameYear = date.getFullYear() === today.getFullYear()
  return `Saved ${date.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: sameYear ? undefined : 'numeric' })}`
}

/** One line about the board itself. */
export function boardSummary(layout: Layout) {
  const lengths = layout.network.tracks.length
  const trains = layout.trains.length
  const land = {
    alpine: 'Alpine',
    plain: 'Meadow',
    winter: 'Winter',
    appalachian: 'Appalachian',
  }[layout.land]
  const parts = [
    `${land} board ${layout.width} × ${layout.depth} m`,
    lengths ? `${lengths} ${lengths === 1 ? 'track' : 'tracks'}` : 'no track yet',
  ]
  if (trains) parts.push(`${trains} ${trains === 1 ? 'train' : 'trains'}`)
  if (layout.gauge === 'standard') parts.push(GAUGES.standard.label.toLowerCase())
  return parts.join(' · ')
}

const GROUND = {
  alpine: ['#3f5a3b', '#56704a'],
  plain: ['#5f7448', '#7c8c58'],
  winter: ['#c9d3d6', '#e8edee'],
  appalachian: ['#8a5a2b', '#9a8a4f'],
} as const
const PLANTS = new Set<Kind>(['pine', 'larch', 'birch', 'shrub', 'oak', 'maple', 'poplar', 'laurel'])
const STONE = new Set<Kind>(['boulder', 'outcrop', 'coalpile'])
const BUILT = new Set<Kind>(objects.filter((k) => !PLANTS.has(k) && !STONE.has(k)))

function n(value: number) {
  return Number(value.toFixed(1))
}

/**
 * A top-down plan of the board as an SVG string: ground, roads, track and
 * structures, trees and buildings. Uses only validated numbers from the layout.
 */
export function planSvg(layout: Layout, maxPlants = 1600): string {
  const { width: w, depth: d, land } = layout
  const [low, high] = GROUND[land] ?? GROUND.plain
  const winter = land === 'winter'
  const nodes = new Map(layout.network.nodes.map((node) => [node.id, node]))
  const lines = { ground: '', bridge: '', tunnel: '' }
  for (const track of layout.network.tracks) {
    const a = nodes.get(track.a)
    const b = nodes.get(track.b)
    if (!a || !b) continue
    const segment =
      track.c1 && track.c2
        ? `M${n(a.x)} ${n(a.z)}C${n(track.c1.x)} ${n(track.c1.z)} ${n(track.c2.x)} ${n(track.c2.z)} ${n(b.x)} ${n(b.z)}`
        : `M${n(a.x)} ${n(a.z)}L${n(b.x)} ${n(b.z)}`
    lines[track.structure in lines ? track.structure : 'ground'] += segment
  }
  const roads = (layout.lanes ?? [])
    .map(
      (lane) =>
        `<path d="M${lane.points.map(([x, z]) => `${n(x)} ${n(z)}`).join('L')}" stroke-width="${n(lane.width)}"/>`,
    )
    .join('')
  let plants = ''
  let stones = ''
  let houses = ''
  const plantPieces = layout.pieces.filter((p) => PLANTS.has(p.kind))
  const step = Math.max(1, Math.ceil(plantPieces.length / maxPlants))
  for (let i = 0; i < plantPieces.length; i += step) {
    const p = plantPieces[i]
    plants += `M${n(p.x)} ${n(p.z)}h0`
  }
  for (const p of layout.pieces) {
    if (STONE.has(p.kind)) stones += `M${n(p.x)} ${n(p.z)}h0`
    else if (BUILT.has(p.kind)) {
      const size = p.kind === 'station' || p.kind === 'church' || p.kind === 'inn' ? 9 : 5
      const s = n(Math.min(14, size * p.scale))
      houses += `<rect x="${n(p.x - s / 2)}" y="${n(p.z - s / 2)}" width="${s}" height="${s}" transform="rotate(${n((-p.yaw * 180) / Math.PI)} ${n(p.x)} ${n(p.z)})"/>`
    }
  }
  const rail = winter ? '#38302b' : '#2a221d'
  const bed = winter ? '#8b8f8a' : '#b9a98b'
  const grid = Math.max(w, d) / 16
  const id = `g${(layout.seed >>> 0).toString(36)}${w}${d}`
  return `<svg class="plan" viewBox="${n(-w / 2)} ${n(-d / 2)} ${w} ${d}" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
<defs><radialGradient id="${id}" cx="50%" cy="45%" r="75%"><stop offset="0" stop-color="${high}"/><stop offset="1" stop-color="${low}"/></radialGradient>
<pattern id="${id}p" width="${n(grid)}" height="${n(grid)}" patternUnits="userSpaceOnUse"><path d="M${n(grid)} 0H0V${n(grid)}" fill="none" stroke="${winter ? '#8a9aa2' : '#e9e3c4'}" stroke-opacity=".14" stroke-width="${n(grid / 40)}"/></pattern></defs>
<rect x="${n(-w / 2)}" y="${n(-d / 2)}" width="${w}" height="${d}" fill="url(#${id})"/>
<rect x="${n(-w / 2)}" y="${n(-d / 2)}" width="${w}" height="${d}" fill="url(#${id}p)"/>
<g fill="none" stroke="${winter ? '#f7f8f4' : '#cdbf9c'}" stroke-linecap="round" stroke-linejoin="round" opacity=".85">${roads}</g>
<path d="${plants}" stroke="${winter ? '#3d5248' : '#22382a'}" stroke-width="5.2" stroke-linecap="round" opacity=".78"/>
<path d="${stones}" stroke="#8e8c84" stroke-width="3.2" stroke-linecap="round"/>
<g fill="none" stroke-linecap="round">
<path d="${lines.ground}${lines.bridge}" stroke="${bed}" stroke-width="5"/>
<path d="${lines.bridge}" stroke="#d8cfb8" stroke-width="8"/>
<path d="${lines.ground}${lines.bridge}" stroke="${rail}" stroke-width="2"/>
<path d="${lines.tunnel}" stroke="${rail}" stroke-width="2" stroke-dasharray="4 4" opacity=".7"/>
</g>
<g fill="${winter ? '#8c3d2a' : '#e9dcc0'}" stroke="#2b2420" stroke-width=".8">${houses}</g>
</svg>`
}

/** Remembered photograph previews, keyed by shelf ID. Failure to store is never fatal. */
export class Previews {
  private readonly storage: () => Storage | undefined
  constructor(storage?: Storage) {
    this.storage = () => {
      if (storage) return storage
      try {
        return window.localStorage
      } catch {
        return undefined
      }
    }
  }
  get(id: string): string | undefined {
    try {
      const value = this.storage()?.getItem(PREVIEW + id)
      return value?.startsWith('data:image/jpeg;base64,') ? value : undefined
    } catch {
      return undefined
    }
  }
  set(id: string, url: string): boolean {
    if (!url.startsWith('data:image/jpeg;base64,')) return false
    try {
      this.storage()?.setItem(PREVIEW + id, url)
      return true
    } catch {
      return false
    }
  }
  remove(id: string) {
    try {
      this.storage()?.removeItem(PREVIEW + id)
    } catch {}
  }
  /** Drop every preview to free storage. Returns how many were removed. */
  clear(): number {
    try {
      const storage = this.storage()
      if (!storage) return 0
      const keys: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (key?.startsWith(PREVIEW)) keys.push(key)
      }
      for (const key of keys) storage.removeItem(key)
      return keys.length
    } catch {
      return 0
    }
  }
  /** Drop previews whose layout is no longer on the shelf. */
  prune(ids: readonly string[]) {
    const keep = new Set(ids)
    try {
      const storage = this.storage()
      if (!storage) return
      const stale: string[] = []
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i)
        if (key?.startsWith(PREVIEW) && !keep.has(key.slice(PREVIEW.length))) stale.push(key)
      }
      for (const key of stale) storage.removeItem(key)
    } catch {}
  }
}

/**
 * Save to the shelf. When browser storage is full, photographs go first: the
 * layout matters more, and a drawn plan takes their place in the gallery.
 */
export function saveMakingRoom(
  shelf: Shelf,
  previews: Previews,
  layout: Layout,
  id?: string,
): { id: string; freed: boolean } {
  try {
    return { id: shelf.save(layout, id), freed: false }
  } catch (error) {
    if (!(error instanceof ShelfError) || !error.message.includes('not enough browser storage'))
      throw error
    if (!previews.clear()) throw error
    return { id: shelf.save(layout, id), freed: true }
  }
}

/**
 * The gauges a blank board can start with. A build offers a gauge once its row is ready, or all of
 * them in preview, so opening standard gauge is a flag flip in `GAUGES` and nothing here changes.
 * A single gauge means there is nothing to choose, and the dialog shows no choice.
 */
export function blankGauges(all: boolean = preview): Gauge[] {
  return offered(Object.keys(GAUGES) as Gauge[], (g) => GAUGES[g].ready, all)
}

/** The sentence under the blank board's picture for a chosen gauge. */
export function blankText(choices: readonly Gauge[], gauge: Gauge = 'metre') {
  const base = 'An empty meadow, 320 × 224 m, ready for track. Opens in Build.'
  if (choices.length < 2) return base
  const { label, gauge: width, catenary } = GAUGES[gauge]
  const wire = catenary.includes('plain') ? 'with overhead wire' : 'no overhead wire'
  return `${base} ${label}: ${width.toFixed(3)} m between the rails, ${wire}.`
}
