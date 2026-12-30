import { type BufferGeometry, Group } from 'three'
import type { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import type { Field } from '../world/field.ts'
import type { Placement } from '../world/types.ts'
import { camphouse } from './appalachian/camphouse.ts'
import { chapel } from './appalachian/chapel.ts'
import { crossbuck } from './appalachian/crossbuck.ts'
import { depot } from './appalachian/depot.ts'
import { mailcart } from './appalachian/mailcart.ts'
import { mountPeople } from './appalachian/people.ts'
import { signal } from './appalachian/signal.ts'
import { store } from './appalachian/store.ts'
import { tank } from './appalachian/tank.ts'
import { mountTipples, tipple } from './appalachian/tipple.ts'
import { isTown, town } from './appalachian/town.ts'
import { isTrackside, mountKit } from './appalachian/trackside.ts'
import { church } from './church.ts'
import { chalet, inn, shed } from './houses.ts'
import { bench, fence, lamp, luggage, traveler } from './props.ts'
import { platform, station } from './station.ts'
import { van } from './van.ts'
import { blockShadow, Paints, Workshop } from './workshop.ts'

const models = {
  van,
  church,
  chalet,
  inn,
  shed,
  station,
  platform,
  bench,
  fence,
  lamp,
  luggage,
  traveler,
  depot,
  tipple,
  camphouse,
  store,
  chapel,
  tank,
  signal,
  mailcart,
  crossbuck,
}
export type VillageKind = keyof typeof models
export type VillagePlacement = {
  kind: VillageKind
  x: number
  y: number
  z: number
  yaw?: number
  scale?: number
  seed?: number
  /** A house whose yard would reach a track or the edge of the board stands without one. */
  bare?: true
}

export const villageFootprints = {
  van: { width: 4.4, depth: 1.9, height: 2.1 },
  church: { width: 11, depth: 16, height: 25 },
  chalet: { width: 10, depth: 8, height: 9.3 },
  inn: { width: 14, depth: 10, height: 12.6 },
  shed: { width: 7, depth: 5, height: 4.6 },
  station: { width: 20.4, depth: 13.8, height: 11 },
  platform: { width: 12, depth: 5, height: 0.4 },
  bench: { width: 2, depth: 0.7, height: 1 },
  traveler: { width: 1, depth: 0.7, height: 1.8 },
  luggage: { width: 1.2, depth: 0.8, height: 0.5 },
  lamp: { width: 0.55, depth: 1.15, height: 3.8 },
  fence: { width: 4, depth: 0.4, height: 1.2 },
  depot: {
    width: 36,
    depth: 17.8,
    height: 10.2,
  },
  tipple: {
    width: 14,
    depth: 12,
    height: 18,
  },
  // Fences, a privy and a washing line stand beside the walls.
  camphouse: {
    width: 10.4,
    walls: 7.1,
    depth: 11.6,
    height: 7.1,
  },
  store: {
    width: 7.8,
    depth: 14.6,
    height: 8.3,
  },
  chapel: {
    width: 7.6,
    depth: 17.2,
    height: 16.1,
  },
  tank: {
    width: 7.2,
    depth: 9.6,
    height: 12,
  },
  signal: {
    width: 2.4,
    depth: 1.2,
    height: 6.4,
  },
  mailcart: {
    width: 2.4,
    depth: 1.2,
    height: 1.75,
  },
  crossbuck: {
    width: 1.5,
    depth: 0.5,
    height: 3.8,
  },
} as const satisfies Record<
  VillageKind,
  { width: number; walls?: number; depth: number; height: number }
>

// Retain only occupied blocks. Neighbourhoods unchanged across overlapping
// loads share their buffers, while each village keeps its own night controls.
type Block = {
  batch: ReturnType<Workshop['finish']>
  shadow?: BufferGeometry | null
  users: number
}
const built = new Map<string, Block>()

// A model file that has not arrived by now is given up on, so a stalled
// download cannot hold up the village, and the board behind it. The procedural stand-in stays
// on the table either way; a file that lands late still grafts on.
export const TIPPLE_GRACE = 60_000

/** Settle as `ready` does, or after `ms` milliseconds, whichever comes first. */
function within(ready: Promise<void>, ms: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const grace = new Promise<void>((done) => {
    timer = setTimeout(done, ms)
  })
  return Promise.race([ready, grace]).finally(() => clearTimeout(timer))
}

/** Whether the yard of a house lies on the board and clear of every track. */
export function yardFits(field: Field, { x, z, yaw, scale }: Placement) {
  const { width, depth } = villageFootprints.camphouse
  const { layout, profile } = field
  const across = Math.ceil(width * scale),
    along = Math.ceil(depth * scale)
  for (let i = 0; i <= across; i++)
    for (let j = 0; j <= along; j++) {
      const u = (i / across - 0.5) * width * scale,
        v = (j / along - 0.5) * depth * scale
      const px = x + u * Math.cos(yaw) + v * Math.sin(yaw),
        pz = z - u * Math.sin(yaw) + v * Math.cos(yaw)
      if (Math.abs(px) > layout.width / 2 - 0.5 || Math.abs(pz) > layout.depth / 2 - 0.5) return false
      if (field.at(px, pz, field.rail) < Math.max(profile.clear, 2.6)) return false
    }
  return true
}

export function createVillage(
  placements: readonly VillagePlacement[],
  winter = false,
  loader: GLTFLoader | null = null,
  grace = TIPPLE_GRACE,
  batchShadows = false,
) {
  const root = new Group()
  root.name = winter ? 'Wintertal' : 'Lichtensee'
  const paints = new Paints()
  const b = new Workshop(winter)
  // Spatial batches keep unseen neighbourhoods cullable while sharing materials across the scene.
  const blocks = new Map<string, VillagePlacement[]>()
  const tipples: VillagePlacement[] = []
  const trackside: VillagePlacement[] = []
  const buildings: VillagePlacement[] = []
  const people: VillagePlacement[] = []
  for (const p of placements) {
    // With the shared decoder-ready loader, tipples show B6's model; without one, as in the
    // Node tests, they batch the procedural stand-in like every other piece.
    if (loader && p.kind === 'tipple') {
      tipples.push(p)
      continue
    }
    if (loader && isTrackside(p)) {
      trackside.push(p)
      continue
    }
    if (loader && isTown(p, batchShadows)) {
      buildings.push(p)
      continue
    }
    // The people of the Appalachian layouts are Blender models too.
    if (loader && batchShadows && p.kind === 'traveler') {
      people.push(p)
      continue
    }
    const key = `${Math.round(p.x / 128)},${Math.round(p.z / 128)}`
    let block = blocks.get(key)
    if (!block) {
      block = []
      blocks.set(key, block)
    }
    block.push(p)
  }
  const occupied = new Map<string, Block>()
  for (const block of blocks.values()) {
    const key = JSON.stringify([winter, block])
    let entry = built.get(key)
    if (!entry) {
      for (const { kind, x, y, z, yaw = 0, seed = 1, scale = 1 } of block) {
        b.reseed(seed)
        b.at(x, y, z, yaw, () => models[kind](b), 0, 0, scale)
      }
      entry = { batch: b.finish(), users: 0 }
      built.set(key, entry)
    }
    entry.users++
    occupied.set(key, entry)
    if (batchShadows && entry.shadow === undefined) entry.shadow = blockShadow(entry.batch)
    b.mount(root, paints, entry.batch, batchShadows ? (entry.shadow ?? undefined) : undefined)
  }
  const plant = loader && tipples.length ? mountTipples(root, tipples, loader) : undefined
  if (plant) paints.pending.push(within(plant.ready, grace))
  const kits = loader
    ? [
        ...(trackside.length ? [mountKit(root, trackside, loader, paints)] : []),
        ...(buildings.length ? [mountKit(root, buildings, loader, paints, town)] : []),
      ]
    : []
  const crowd = loader && people.length ? mountPeople(root, people, loader, paints) : undefined
  if (crowd) paints.pending.push(within(crowd.ready, grace))
  for (const kit of kits) paints.pending.push(within(kit.ready, grace))
  const files = [plant, ...kits, crowd].flatMap((each) => each?.ready ?? [])
  let whole = !files.length
  const arrived = Promise.all(files).then(() => {
    whole = true
  })
  return {
    root,
    ready: Promise.all(paints.pending).then(() => {}),
    /** False while a slow model file is still on its way and an outline holds its place. */
    get whole() {
      return whole
    },
    /** Resolves once every model file has landed or failed, however long it takes. */
    arrived,
    /** `painted` is false where the film lays the light of the lamps over the picture. */
    setNight(blend: number, painted = true) {
      paints.pools = painted ? 1 : 0
      paints.setNight(blend)
      plant?.setNight(blend)
      for (const kit of kits) kit.setNight(blend, painted)
    },
    /** Once a picture: the drawing buffer's height, and whether this device may show close detail. */
    setDetail(height: number, full: boolean) {
      for (const kit of kits) kit.setDetail(height, full)
      crowd?.setDetail(height, full)
    },
    /** Resolves once no close detail is on its way. */
    settled: () => Promise.all(kits.map((kit) => kit.settled())).then(() => {}),
    dispose() {
      root.removeFromParent()
      plant?.dispose()
      for (const kit of kits) kit.dispose()
      crowd?.dispose()
      for (const [key, entry] of occupied) {
        if (--entry.users === 0) {
          built.delete(key)
          for (const geo of entry.batch.values()) geo.dispose()
          entry.shadow?.dispose()
        }
      }
      occupied.clear()
      root.clear()
      paints.dispose()
    },
  }
}
